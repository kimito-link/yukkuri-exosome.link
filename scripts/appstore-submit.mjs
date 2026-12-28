#!/usr/bin/env node
// Submit a build for review on App Store Connect.
// Ported from fujisan-clean — partner-app 用に default BUNDLE_ID のみ変更。
//
// Reads:
//   env APPSTORE_CONNECT_KEY_ID
//   env APPSTORE_CONNECT_ISSUER_ID
//   env APPSTORE_CONNECT_API_KEY_P8_PATH (path to .p8) OR APPSTORE_CONNECT_API_KEY_P8_BASE64
//   env APP_BUNDLE_ID (default: com.reversehack.partner)
//   env IOS_BUILD_NUMBER (CFBundleVersion to pick up; if unset, uses latest VALID build)
//   ./package.json -> version (marketing)
//   ./release-notes/CURRENT-ja.txt (whatsNew)
//
// Steps:
//   1. Find app by bundleId
//   2. Wait for the build to finish processing (max 30 min)
//   3. Find or create AppStoreVersion=<marketing>, copy metadata from latest READY_FOR_SALE
//   4. PATCH ja localization with whatsNew
//   5. Link build
//   6. Copy review detail from latest READY_FOR_SALE if missing
//   7. Create reviewSubmission, add item, PATCH submitted=true
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeAscClient, findApp, listVersions, getLocalizations, getReviewDetail, findBuildByVersion, listRecentBuilds, sleep } from './lib/asc-api.mjs';
import { loadAppConfig } from './lib/app-config.mjs';
import { uploadIPhoneScreenshots } from './lib/asc-screenshot-upload.mjs';
import { ensureFreePricing } from './lib/asc-pricing.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const APP_CONFIG = loadAppConfig();
const PRODUCTION_URL = `https://${APP_CONFIG.identity.productionDomain}`;

const BUNDLE_ID = process.env.APP_BUNDLE_ID || APP_CONFIG.identity.bundleId;
const PLATFORM = 'IOS';
const POLL_INTERVAL_MS = 30_000;
const POLL_MAX_MIN = 30;

function readMarketingVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  return String(pkg.version).trim();
}

// Apple Guideline 2.3.10: App Store メタデータに他社プラットフォーム名を含めると審査で弾かれる。
// 文字数制限と同じく「アップロード前に弾く」ことで時間とランナー秒を節約する。
const BANNED_IN_IOS_WHATS_NEW = [
  'Android',
  'Google Play',
  'Play Store',
  'Play Console',
  'Galaxy Store',
  'Amazon Appstore',
];

function assertNoBannedPlatformReferences(text) {
  const hits = BANNED_IN_IOS_WHATS_NEW.filter((w) =>
    text.toLowerCase().includes(w.toLowerCase()),
  );
  if (hits.length > 0) {
    throw new Error(
      `release-notes/CURRENT-ja.txt contains references to other platforms (${hits.join(', ')}). ` +
        `App Store rejects this under Guideline 2.3.10. ` +
        `Rephrase the notes to be platform-neutral and try again.`,
    );
  }
}

function stripDisallowedEmoji(text) {
  // App Store Connect は whatsNew に絵文字を許可しない
  // (409 ENTITY_ERROR.ATTRIBUTE.INVALID.INVALID_CHARACTERS。🐢🌱 で実測、2026-06-11)。
  // Google Play は絵文字OKなので release-notes/CURRENT-ja.txt 自体には残し、
  // iOS 提出時だけここで除去する。
  return text
    .replace(/\p{Extended_Pictographic}(\u200D\p{Extended_Pictographic})*/gu, '')
    .replace(/[\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F\u200D]/gu, '')
    .replace(/[ \t]+$/gm, '');
}

function readWhatsNew() {
  const p = path.join(REPO, 'release-notes', 'CURRENT-ja.txt');
  if (!fs.existsSync(p)) {
    throw new Error(`Missing release-notes/CURRENT-ja.txt at ${p}`);
  }
  const text = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n').trim();
  assertNoBannedPlatformReferences(text);
  const sanitized = stripDisallowedEmoji(text).trim();
  if (sanitized !== text) {
    console.log('  [whatsNew] App Store が許可しない絵文字を除去しました（Play 側の listing には影響なし）');
  }
  return sanitized;
}

function resolvePrivateKey() {
  const direct = process.env.APPSTORE_CONNECT_API_KEY_P8;
  if (direct && direct.includes('BEGIN PRIVATE KEY')) return direct;
  const filePath = process.env.APPSTORE_CONNECT_API_KEY_P8_PATH;
  if (filePath && fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8');
  }
  const b64 = process.env.APPSTORE_CONNECT_API_KEY_P8_BASE64;
  if (b64) {
    return Buffer.from(b64.trim(), 'base64').toString('utf8');
  }
  throw new Error('Provide APPSTORE_CONNECT_API_KEY_P8_PATH, _BASE64, or _P8 env');
}

async function pollBuildProcessing(api, appId, marketing, buildNumber) {
  const maxLoops = Math.ceil((POLL_MAX_MIN * 60_000) / POLL_INTERVAL_MS);
  for (let i = 0; i < maxLoops; i++) {
    const build = buildNumber
      ? await findBuildByVersion(api, appId, marketing, buildNumber)
      : (await listRecentBuilds(api, appId, 5))[0];
    if (build) {
      console.log(`  build attempt ${i + 1}/${maxLoops}: state=${build.processingState} marketing=${build.marketingVersion} bn=${build.buildNumber}`);
      if (build.processingState === 'VALID') return build;
      if (build.processingState === 'INVALID' || build.processingState === 'FAILED') {
        throw new Error(`Build ${build.id} processing FAILED on Apple side.`);
      }
    } else {
      console.log(`  build attempt ${i + 1}/${maxLoops}: no matching build yet`);
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error('Build did not reach VALID within timeout');
}

// Apple normalizes trailing-zero version segments, so "1.0" and "1.0.0" both
// describe the same logical version. We treat them as equivalent when looking
// for an existing PREPARE_FOR_SUBMISSION version.
function normalizeVersion(v) {
  if (!v) return '';
  return String(v).replace(/(\.0)+$/, '');
}

// Fallback copyright string used when no prior live version exists and
// Apple has not auto-populated it. Apple requires copyright on the
// appStoreVersion before submit-for-review.
const DEFAULT_COPYRIGHT = process.env.IOS_COPYRIGHT || `© ${new Date().getFullYear()} ${APP_CONFIG.contact.companyName || 'BEST TRUST K.K.'}`;

// Backfill copyright on an existing version if Apple has it empty.
// Idempotent — does nothing when copyright is already set, so user
// edits in the ASC UI survive subsequent runs.
async function ensureVersionCopyright(api, version) {
  if (version.copyright && String(version.copyright).trim().length > 0) {
    return;
  }
  console.log(`  setting copyright on version ${version.id} -> "${DEFAULT_COPYRIGHT}"`);
  try {
    await api('PATCH', `/v1/appStoreVersions/${version.id}`, {
      data: {
        type: 'appStoreVersions',
        id: version.id,
        attributes: { copyright: DEFAULT_COPYRIGHT },
      },
    });
    version.copyright = DEFAULT_COPYRIGHT;
  } catch (e) {
    console.log(`  (copyright patch failed; continuing) ${e.message.slice(0, 200)}`);
  }
}

async function ensureVersion(api, appId, marketing) {
  const all = await listVersions(api, appId, 50);
  const targetNorm = normalizeVersion(marketing);

  const exactMatch = all.find((v) => v.platform === PLATFORM && v.versionString === marketing);
  if (exactMatch) {
    console.log(`  version ${marketing} already exists (id=${exactMatch.id} state=${exactMatch.appStoreState})`);
    await ensureVersionCopyright(api, exactMatch);
    return exactMatch;
  }

  // Apple's ASC web UI auto-creates an initial appStoreVersion when the app
  // record is created (e.g. "1.0" from the UI even if package.json says
  // "1.0.0"). Reuse it instead of trying to POST a second one, which Apple
  // rejects with 409 "You cannot create a new version of the App in the
  // current state."
  const editableStates = new Set([
    'PREPARE_FOR_SUBMISSION',
    'DEVELOPER_REJECTED',
    'METADATA_REJECTED',
    'REJECTED',
    'INVALID_BINARY',
    'WAITING_FOR_REVIEW',
  ]);
  const reusable = all.find(
    (v) =>
      v.platform === PLATFORM &&
      editableStates.has(v.appStoreState) &&
      normalizeVersion(v.versionString) === targetNorm,
  );
  // Release timing: 環境変数 IOS_RELEASE_TYPE で切替可能。
  //   AFTER_APPROVAL (default) — 審査通過後に自動でストア公開（最速）
  //   MANUAL                   — 「リリース待ち」で停止し、release-now で手動キック
  //   SCHEDULED                — earliestReleaseDate を別途指定する場合に使う
  // 「審査通ったのにストアに反映されない」を防ぐため、デフォルトを AFTER_APPROVAL に変更。
  const RELEASE_TYPE = (process.env.IOS_RELEASE_TYPE || 'AFTER_APPROVAL').toUpperCase();

  if (reusable) {
    if (reusable.versionString !== marketing) {
      console.log(
        `  reusing existing version id=${reusable.id} state=${reusable.appStoreState}; ` +
          `patching versionString "${reusable.versionString}" -> "${marketing}" to match build`,
      );
      try {
        await api('PATCH', `/v1/appStoreVersions/${reusable.id}`, {
          data: {
            type: 'appStoreVersions',
            id: reusable.id,
            attributes: { versionString: marketing },
          },
        });
        reusable.versionString = marketing;
      } catch (e) {
        console.log(`  (versionString patch failed; continuing with existing ${reusable.versionString}) ${e.message.slice(0, 200)}`);
      }
    } else {
      console.log(`  reusing existing version id=${reusable.id} versionString=${reusable.versionString} state=${reusable.appStoreState}`);
    }
    // 既存バージョンが MANUAL で作られていても、本実行で AFTER_APPROVAL に上書きする。
    // これで「以前 MANUAL で作ったバージョンが審査通過後に止まる」事故を防ぐ。
    try {
      await api('PATCH', `/v1/appStoreVersions/${reusable.id}`, {
        data: {
          type: 'appStoreVersions',
          id: reusable.id,
          attributes: { releaseType: RELEASE_TYPE },
        },
      });
      console.log(`  patched releaseType -> ${RELEASE_TYPE}`);
    } catch (e) {
      // 編集不可状態ならスキップ（READY_FOR_SALE 等）。fail-soft で続行。
      console.log(`  (releaseType patch skipped: ${e.message.slice(0, 120)})`);
    }
    await ensureVersionCopyright(api, reusable);
    return reusable;
  }

  const live = all.find((v) => v.platform === PLATFORM && v.appStoreState === 'READY_FOR_SALE');
  console.log(`  creating new appStoreVersion ${marketing} (copyright copied from ${live?.versionString || 'n/a'}, releaseType=${RELEASE_TYPE})`);
  try {
    const created = await api('POST', '/v1/appStoreVersions', {
      data: {
        type: 'appStoreVersions',
        attributes: {
          platform: PLATFORM,
          versionString: marketing,
          copyright: live?.copyright || DEFAULT_COPYRIGHT,
          releaseType: RELEASE_TYPE,
        },
        relationships: { app: { data: { type: 'apps', id: appId } } },
      },
    });
    return {
      id: created.data.id,
      platform: PLATFORM,
      versionString: marketing,
      appStoreState: created.data.attributes.appStoreState,
      copyright: created.data.attributes.copyright,
    };
  } catch (e) {
    if (!e.message.includes('409')) throw e;
    console.log('\n  ----- 409 diagnostic -----');
    console.log(`  POST /v1/appStoreVersions returned 409. Dumping app state...`);
    try {
      const appInfos = await api('GET', `/v1/apps/${appId}/appInfos`);
      console.log(`  appInfos.data.length = ${appInfos.data?.length}`);
      for (const ai of appInfos.data || []) {
        console.log(`    appInfo id=${ai.id} state=${ai.attributes.appStoreState} platforms=${JSON.stringify(ai.attributes.platforms)} appStoreAgeRating=${ai.attributes.appStoreAgeRating}`);
      }
    } catch (sub) { console.log(`  (appInfos failed: ${sub.message.slice(0, 200)})`); }
    try {
      const versions = await api('GET', `/v1/apps/${appId}/appStoreVersions?limit=50`);
      console.log(`  appStoreVersions.data.length = ${versions.data?.length}`);
      for (const v of versions.data || []) {
        console.log(`    version id=${v.id} platform=${v.attributes.platform} versionString=${v.attributes.versionString} state=${v.attributes.appStoreState}`);
      }
    } catch (sub) { console.log(`  (versions failed: ${sub.message.slice(0, 200)})`); }
    try {
      const app = await api('GET', `/v1/apps/${appId}?fields[apps]=bundleId,name,sku,primaryLocale,contentRightsDeclaration`);
      console.log(`  app.attributes = ${JSON.stringify(app.data.attributes)}`);
    } catch (sub) { console.log(`  (app failed: ${sub.message.slice(0, 200)})`); }
    console.log('  ----- end diagnostic -----\n');
    throw e;
  }
}

// Read a fallback metadata file from store-assets/appstore. Returns
// trimmed contents or undefined if the file is missing/empty.
function readAppstoreMetaFile(name) {
  const p = path.join(REPO, 'store-assets', 'appstore', name);
  if (!fs.existsSync(p)) return undefined;
  const v = fs.readFileSync(p, 'utf8').trim();
  return v.length > 0 ? v : undefined;
}

// Fallback metadata used when no prior live version exists and Apple has
// not auto-populated the localization. Constants for non-localized URLs.
const STORE_SUPPORT_URL = APP_CONFIG.contact.supportUrl;
const STORE_MARKETING_URL = APP_CONFIG.contact.marketingUrl || PRODUCTION_URL;
const STORE_PRIVACY_URL = APP_CONFIG.contact.privacyUrl;
const STORE_DATA_DELETION_URL = APP_CONFIG.contact.dataDeletionUrl || `${PRODUCTION_URL}/account/delete-request`;
const APP_INFO_LOCALE = process.env.ASC_APP_INFO_LOCALE || 'ja';

async function ensureLocalization(api, versionId, sourceLocId, whatsNew) {
  const locs = await getLocalizations(api, versionId);
  let ja = locs.find((l) => l.attributes.locale === 'ja');
  let copy = null;
  if (sourceLocId) {
    const sourceLocs = await getLocalizations(api, sourceLocId);
    copy = sourceLocs.find((l) => l.attributes.locale === 'ja');
  }
  // whatsNew belongs to UPDATES, not initial releases. When there is no
  // prior live version to compare against, Apple rejects PATCH with
  // 409 STATE_ERROR "Attribute 'whatsNew' cannot be edited at this time".
  const includeWhatsNew = !!sourceLocId;
  const fallbackDescription = readAppstoreMetaFile('description-ja.txt');
  const fallbackKeywords = readAppstoreMetaFile('keywords-ja.txt');
  const fallbackPromotionalText = readAppstoreMetaFile('promotional-text-ja.txt');
  const attrs = {
    description:
      copy?.attributes?.description || ja?.attributes?.description || fallbackDescription,
    keywords: copy?.attributes?.keywords || ja?.attributes?.keywords || fallbackKeywords,
    marketingUrl:
      copy?.attributes?.marketingUrl || ja?.attributes?.marketingUrl || STORE_MARKETING_URL,
    supportUrl: copy?.attributes?.supportUrl || ja?.attributes?.supportUrl || STORE_SUPPORT_URL,
    promotionalText:
      copy?.attributes?.promotionalText ||
      ja?.attributes?.promotionalText ||
      fallbackPromotionalText ||
      undefined,
    ...(includeWhatsNew ? { whatsNew } : {}),
  };
  const patchWithRetry = async (id, body) => {
    try {
      return await api('PATCH', `/v1/appStoreVersionLocalizations/${id}`, body);
    } catch (e) {
      // Defensive retry: if Apple still rejects whatsNew (e.g. version
      // state changed mid-flight), strip it and try once more.
      if (e.message.includes("'whatsNew' cannot be edited")) {
        console.log(`  whatsNew not editable; retrying without it`);
        const { whatsNew: _, ...rest } = body.data.attributes;
        return await api('PATCH', `/v1/appStoreVersionLocalizations/${id}`, {
          data: { ...body.data, attributes: rest },
        });
      }
      throw e;
    }
  };
  if (ja) {
    console.log(`  patch ja localization id=${ja.id}${includeWhatsNew ? '' : ' (skip whatsNew: initial release)'}`);
    await patchWithRetry(ja.id, {
      data: { type: 'appStoreVersionLocalizations', id: ja.id, attributes: attrs },
    });
  } else {
    console.log(`  create ja localization${includeWhatsNew ? '' : ' (skip whatsNew: initial release)'}`);
    const r = await api('POST', '/v1/appStoreVersionLocalizations', {
      data: {
        type: 'appStoreVersionLocalizations',
        attributes: { locale: 'ja', ...attrs },
        relationships: {
          appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } },
        },
      },
    });
    ja = r.data;
  }
  return ja;
}

async function ensureAppInfoLocalization(api, appId) {
  console.log('  sync App Info localization (name / subtitle / privacy URLs)');
  let appInfo = null;
  try {
    const appInfos = await api('GET', `/v1/apps/${appId}/appInfos?limit=10&fields[appInfos]=appStoreState`);
    appInfo =
      (appInfos.data || []).find((ai) => ai.attributes?.appStoreState === 'PREPARE_FOR_SUBMISSION') ||
      (appInfos.data || [])[0] ||
      null;
  } catch (e) {
    console.log(`  WARN: appInfos read failed; privacy URL may need ASC UI check: ${e.message.slice(0, 240)}`);
    return;
  }
  if (!appInfo) {
    console.log('  WARN: no appInfo found; skipping app-level metadata sync.');
    return;
  }

  const subtitle =
    readAppstoreMetaFile('subtitle-ja.txt') ||
    process.env.ASC_APP_SUBTITLE_JA ||
    '紹介・報酬管理パートナーアプリ';
  // locale must NOT be included in PATCH (Apple returns 409 ATTRIBUTE.NOT_ALLOWED).
  // It is only valid on POST (create). Build separate attr objects.
  const attrsForPatch = {
    name: APP_CONFIG.identity.displayName,
    subtitle,
    privacyPolicyUrl: STORE_PRIVACY_URL,
    privacyChoicesUrl: STORE_DATA_DELETION_URL,
  };
  const attrsForPost = { locale: APP_INFO_LOCALE, ...attrsForPatch };

  let loc = null;
  try {
    const locs = await api(
      'GET',
      `/v1/appInfos/${appInfo.id}/appInfoLocalizations?fields[appInfoLocalizations]=locale,name,subtitle,privacyPolicyUrl,privacyChoicesUrl,privacyPolicyText`,
    );
    loc = (locs.data || []).find((l) => l.attributes?.locale === APP_INFO_LOCALE) || null;
  } catch (e) {
    console.log(`  WARN: appInfoLocalizations read failed; continuing: ${e.message.slice(0, 240)}`);
    return;
  }

  try {
    if (loc) {
      await api('PATCH', `/v1/appInfoLocalizations/${loc.id}`, {
        data: { type: 'appInfoLocalizations', id: loc.id, attributes: attrsForPatch },
      });
      console.log(`  appInfoLocalization patched id=${loc.id} privacy=${STORE_PRIVACY_URL}`);
    } else {
      const r = await api('POST', '/v1/appInfoLocalizations', {
        data: {
          type: 'appInfoLocalizations',
          attributes: attrsForPost,
          relationships: {
            appInfo: { data: { type: 'appInfos', id: appInfo.id } },
          },
        },
      });
      console.log(`  appInfoLocalization created id=${r.data?.id || '(unknown)'} privacy=${STORE_PRIVACY_URL}`);
    }
  } catch (e) {
    console.log(`  WARN: appInfoLocalization write failed; ASC UI may need manual confirmation: ${e.message.slice(0, 400)}`);
  }
}

async function linkBuild(api, versionId, buildId) {
  console.log(`  link build ${buildId}`);
  await api('PATCH', `/v1/appStoreVersions/${versionId}/relationships/build`, {
    data: { type: 'builds', id: buildId },
  });
}

// Set contentRightsDeclaration on the app — required before Apple lets us submit.
// ゆっくりエクソソームは自社コンテンツのみ（第三者の著作権コンテンツを使用しない）。
// Set primary/secondary category on appInfo — required before review submission.
// Health & Fitness (primary) / Lifestyle (secondary) for ゆっくりエクソソーム.
async function ensureAppCategories(api, appId) {
  let appInfoId = null;
  try {
    const r = await api('GET', `/v1/apps/${appId}/appInfos?limit=5`);
    const info =
      (r.data || []).find((ai) => ai.attributes?.appStoreState === 'PREPARE_FOR_SUBMISSION') ||
      (r.data || [])[0] ||
      null;
    appInfoId = info?.id || null;
  } catch (e) {
    console.log(`  WARN: could not fetch appInfo for category: ${e.message.slice(0, 200)}`);
    return;
  }
  if (!appInfoId) { console.log('  WARN: no appInfo found; skipping category set.'); return; }
  try {
    await api('PATCH', `/v1/appInfos/${appInfoId}`, {
      data: {
        type: 'appInfos',
        id: appInfoId,
        relationships: {
          primaryCategory: { data: { type: 'appCategories', id: APP_CONFIG.stores.primaryCategory } },
          secondaryCategory: { data: { type: 'appCategories', id: 'LIFESTYLE' } },
        },
      },
    });
    console.log('  categories: HEALTH_AND_FITNESS (primary) / LIFESTYLE (secondary)');
  } catch (e) {
    console.log(`  WARN: categories patch failed (continuing): ${e.message.slice(0, 400)}`);
  }
}

async function ensureContentRightsDeclaration(api, appId) {
  try {
    await api('PATCH', `/v1/apps/${appId}`, {
      data: {
        type: 'apps',
        id: appId,
        attributes: { contentRightsDeclaration: 'DOES_NOT_USE_THIRD_PARTY_CONTENT' },
      },
    });
    console.log('  content rights declaration: DOES_NOT_USE_THIRD_PARTY_CONTENT');
  } catch (e) {
    console.log(`  WARN: contentRightsDeclaration patch failed (continuing): ${e.message.slice(0, 400)}`);
  }
}

// Submit age rating declaration — required before Apple lets us add a
// reviewSubmissionItem. Every attribute must be set explicitly; omitting
// any one causes 409 ENTITY_ERROR.ATTRIBUTE.REQUIRED.
// Values chosen for "ゆっくりエクソソーム": a health/wellness info app with
// no mature content, no user-generated content, no gambling, no violence.
// Guideline reference: App Store Connect API /v1/ageRatingDeclarations/{id}
async function ensureAgeRatingDeclaration(api, appId) {
  // The ageRatingDeclaration ID == the appInfo ID (NOT the appStoreVersion ID).
  // Fetch via appInfos?include=ageRatingDeclaration to get the correct ID.
  // Verified field set against ASC API 2026-06 — all 24 required attributes.
  let declId = null;
  try {
    // ★公開済みの版（READY_FOR_SALE など）と提出準備中の新版（PREPARE_FOR_SUBMISSION）の appInfo が並ぶことがある。
    //   先頭の included を取ると公開済み側（編集できない）を掴み、PATCH が 409「not editable」で失敗し、
    //   提出が socialMedia などの未回答で止まる（2026-12-25 0.2.2 で実際に起きた。本家 kimitolink-linktree の
    //   resolveAgeRatingDeclaration と同じ直し）。準備中の appInfo を優先する。
    const infos = await api('GET', `/v1/apps/${appId}/appInfos?limit=10&fields[appInfos]=appStoreState`);
    const ordered = [
      ...(infos.data || []).filter((ai) => ai.attributes?.appStoreState === 'PREPARE_FOR_SUBMISSION'),
      ...(infos.data || []).filter((ai) => ai.attributes?.appStoreState !== 'PREPARE_FOR_SUBMISSION'),
    ];
    for (const ai of ordered) {
      try {
        const r = await api('GET', `/v1/appInfos/${ai.id}/ageRatingDeclaration`);
        const d = Array.isArray(r?.data) ? r.data[0] : r?.data;
        if (d?.id) {
          declId = d.id;
          console.log(`  age rating declaration: appInfo ${ai.id} (state=${ai.attributes?.appStoreState}) の id=${declId} を使う`);
          break;
        }
      } catch (e) {
        console.log(`  WARN: appInfo ${ai.id} の ageRatingDeclaration を取れない: ${e.message.slice(0, 120)}`);
      }
    }
  } catch (e) {
    console.log(`  WARN: could not fetch ageRatingDeclaration id: ${e.message.slice(0, 200)}`);
    return;
  }
  if (!declId) {
    console.log('  WARN: no ageRatingDeclaration found for this app.');
    return;
  }
  const body = {
    data: {
      type: 'ageRatingDeclarations',
      id: declId,
      attributes: {
        // ゆっくりエクソソーム: health/wellness info app, 4+ rating.
        advertising: false,
        ageAssurance: false,
        ageRatingOverride: 'NONE',
        alcoholTobaccoOrDrugUseOrReferences: 'NONE',
        contests: 'NONE',
        gambling: false,
        gamblingSimulated: 'NONE',
        gunsOrOtherWeapons: 'NONE',
        healthOrWellnessTopics: true,
        horrorOrFearThemes: 'NONE',
        kidsAgeBand: null,
        lootBox: false,
        matureOrSuggestiveThemes: 'NONE',
        medicalOrTreatmentInformation: 'INFREQUENT_OR_MILD',
        messagingAndChat: false,
        parentalControls: false,
        profanityOrCrudeHumor: 'NONE',
        // 2026-12 に App Store Connect が必須にした項目。SNS の機能（他人の投稿を見る・つながる）は無い。
        socialMedia: false,
        sexualContentGraphicAndNudity: 'NONE',
        sexualContentOrNudity: 'NONE',
        unrestrictedWebAccess: false,
        userGeneratedContent: false,
        violenceCartoonOrFantasy: 'NONE',
        violenceRealistic: 'NONE',
        violenceRealisticProlongedGraphicOrSadistic: 'NONE',
      },
    },
  };
  try {
    await api('PATCH', `/v1/ageRatingDeclarations/${declId}`, body);
    console.log(`  age rating declaration: set OK (id=${declId}, 4+, healthOrWellnessTopics=true)`);
  } catch (e) {
    console.log(`  WARN: age rating declaration patch failed (continuing): ${e.message.slice(0, 400)}`);
  }
}

// Fallback reviewer-contact details used when no prior version exists.
// Apple rejects review submission when appStoreReviewDetail is missing
// or has invalid relationships, so we ALWAYS create one on initial
// releases.
// Auto-enable demoAccountRequired whenever a username is provided —
// otherwise Apple's reviewer can't access the partner dashboard
// (login-only) and METADATA_REJECTED is almost guaranteed.
const _DEMO_USER = process.env.IOS_REVIEW_DEMO_USERNAME || null;
const _DEMO_PASS = process.env.IOS_REVIEW_DEMO_PASSWORD || null;
const _DEMO_REQUIRED =
  process.env.IOS_REVIEW_DEMO_REQUIRED === 'true' || (!!_DEMO_USER && !!_DEMO_PASS);

// Identity + business-model values come from app.config.json (single source
// of truth across scripts). Env vars override per-deployment if set.
const REVIEW_CONTACT_DEFAULTS = {
  contactFirstName: process.env.IOS_REVIEW_CONTACT_FIRST_NAME || APP_CONFIG.contact.firstName,
  contactLastName: process.env.IOS_REVIEW_CONTACT_LAST_NAME || APP_CONFIG.contact.lastName,
  contactPhone: process.env.IOS_REVIEW_CONTACT_PHONE || APP_CONFIG.contact.phoneE164,
  contactEmail: process.env.IOS_REVIEW_CONTACT_EMAIL || APP_CONFIG.contact.email,
  demoAccountRequired: _DEMO_REQUIRED,
  demoAccountName: _DEMO_USER,
  demoAccountPassword: _DEMO_PASS,
  notes:
    process.env.IOS_REVIEW_NOTES ||
    'Reviewer Notes for Yukkuri Exosome (ゆっくりエクソソーム)\n' +
      '\n' +
      'OVERVIEW\n' +
      'This is a free self-care logging app paired with three original "yukkuri" (slow-life) cartoon characters: Rinku, Konta, and Tanu-nee. Users record daily skin condition, fatigue level, supplement intake, and clinic visit notes. All data is stored locally on the device (localStorage + IndexedDB) — there is NO server upload, NO third-party data sharing, NO account creation, NO sign-in, NO in-app purchase.\n' +
      '\n' +
      'REVIEWER ACCESS\n' +
      '- No login required. The app opens directly to the Today screen on first launch.\n' +
      '- Demo credentials are NOT needed because there is no account system.\n' +
      '- All features (Today / Care / Boost / Garden / Me tabs) are accessible immediately upon install.\n' +
      '\n' +
      'DATA & PRIVACY\n' +
      '- No user account, no personal information collected.\n' +
      '- All entries stored in browser localStorage and IndexedDB on the device only.\n' +
      '- No analytics, no advertising SDK.\n' +
      '- No third-party authentication (Apple, Google, etc.).\n' +
      '\n' +
      'NATIVE WRAPPER\n' +
      `This iOS app is a Capacitor wrapper around the production web app at ${PRODUCTION_URL}.\n` +
      'The native shell loads the same site that has been live and indexed since 2026-05.\n' +
      '\n' +
      'CONTENT NOTES\n' +
      '- The app references "exosome" and "supernatant" research by Dr. Minoru Ueda (Professor Emeritus, Osaka University, public author of the 2022 book on regenerative medicine). The app is NOT affiliated with any specific clinic or product, and makes NO medical claims, NO diagnosis features, NO treatment recommendations.\n' +
      '- The "+O-tsubu" notation displayed in the body signal map is an illustrative metaphor only, not a measured value.\n' +
      '- The app explicitly directs users to consult medical professionals for any actual treatment.\n' +
      '\n' +
      'AGE RATING\n' +
      '4+ is appropriate. No mature themes, no medical or treatment instructions, no gambling, no user-generated content.\n' +
      '\n' +
      'CONTACT\n' +
      `- Support URL: ${PRODUCTION_URL}/about/\n` +
      `- Email: ${APP_CONFIG.contact.email}\n` +
      `- Phone: ${APP_CONFIG.contact.phoneE164}\n` +
      '\n' +
      'Thank you for the review.',
};

async function ensureReviewDetail(api, versionId, sourceVersionId) {
  let target = await getReviewDetail(api, versionId);
  let source = null;
  if (sourceVersionId) source = await getReviewDetail(api, sourceVersionId);
  // Build attributes: prefer existing-target values, then source values,
  // then env-supplied defaults. This way subsequent runs do not clobber
  // user edits made in the ASC web UI.
  const pick = (key) =>
    target?.attributes?.[key] ??
    source?.attributes?.[key] ??
    REVIEW_CONTACT_DEFAULTS[key];
  const attrs = {
    contactFirstName: pick('contactFirstName'),
    contactLastName: pick('contactLastName'),
    contactPhone: pick('contactPhone'),
    contactEmail: pick('contactEmail'),
    // demoAccountName/Password MUST follow the same env-first rule as
    // `notes` below. The previous `pick()`-only path preferred the
    // existing value on the version row, so once a stale or non-email
    // string was stored (e.g. "apple-reviewer" without the
    // "@best-trust.biz" suffix), every subsequent resubmit kept it.
    // v1.0.6 hit exactly this trap: secrets held the full email,
    // Clerk's verify_password gate passed, but App Store Connect showed
    // Apple's reviewer just "apple-reviewer" — not a valid email at
    // our Clerk sign-in form, so the iPad reviewer reported "we are
    // unable to access" and v1.0.6 was REJECTED.
    // See _docs/apple-reject-v1-0-6.md for the full diagnosis.
    demoAccountName: _DEMO_USER || pick('demoAccountName') || undefined,
    demoAccountPassword: _DEMO_PASS || pick('demoAccountPassword') || undefined,
    demoAccountRequired:
      typeof (target?.attributes?.demoAccountRequired ?? source?.attributes?.demoAccountRequired) ===
      'boolean'
        ? (target?.attributes?.demoAccountRequired ?? source?.attributes?.demoAccountRequired)
        : REVIEW_CONTACT_DEFAULTS.demoAccountRequired,
    // notes MUST reflect the CURRENT build. pick() prefers the existing
    // value on the version row, so on every resubmit the PREVIOUS reject's
    // narrative (and an outdated question set) was carried forward and the
    // 2.1(b) "Information Needed" hold never cleared — this is exactly why
    // v1.0.4 kept getting "the issues we previously identified still need
    // your attention". Always push freshly-built notes. The
    // IOS_REVIEW_NOTES env var still overrides (it is baked into
    // REVIEW_CONTACT_DEFAULTS.notes), so the ops escape hatch is intact.
    notes: REVIEW_CONTACT_DEFAULTS.notes,
  };
  // Apple hard-limits review notes to 4000 chars. Exceeding it returns a
  // 409 ENTITY_ERROR.ATTRIBUTE.INVALID.TOO_LONG that aborts the ENTIRE
  // submit (it did, on the first v1.0.5 attempt — build + upload + the
  // reviewer-cred gate all passed, then the submit died here). Clamp as a
  // permanent last-resort safety net so a future notes edit can never
  // again fail the release on length. The current notes are ~3.3k by
  // design; this should never fire.
  if (typeof attrs.notes === 'string' && attrs.notes.length > 4000) {
    console.warn(
      `  WARN: review notes ${attrs.notes.length} chars exceeds Apple's 4000 limit; truncating to fit.`,
    );
    attrs.notes = attrs.notes.slice(0, 3988) + '\n[truncated]';
  }
  if (target) {
    console.log(`  patch review detail id=${target.id}`);
    await api('PATCH', `/v1/appStoreReviewDetails/${target.id}`, {
      data: { type: 'appStoreReviewDetails', id: target.id, attributes: attrs },
    });
  } else {
    console.log(`  create review detail (defaults; ${sourceVersionId ? `copy from ${sourceVersionId}` : 'no prior version'})`);
    await api('POST', '/v1/appStoreReviewDetails', {
      data: {
        type: 'appStoreReviewDetails',
        attributes: attrs,
        relationships: {
          appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } },
        },
      },
    });
  }
}

async function cancelOpenReviewSubmissions(api, appId) {
  const r = await api(
    'GET',
    `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=${PLATFORM}&filter[state]=READY_FOR_REVIEW,WAITING_FOR_REVIEW,UNRESOLVED_ISSUES`,
  );
  for (const sub of r.data || []) {
    try {
      console.log(`  cancel reviewSubmission id=${sub.id} state=${sub.attributes.state}`);
      await api('PATCH', `/v1/reviewSubmissions/${sub.id}`, {
        data: { type: 'reviewSubmissions', id: sub.id, attributes: { canceled: true } },
      });
    } catch (e) {
      try {
        await api('PATCH', `/v1/reviewSubmissions/${sub.id}`, {
          data: {
            type: 'reviewSubmissions',
            id: sub.id,
            attributes: { cancellationRequested: true },
          },
        });
      } catch (e2) {
        console.log(`  (cancel reviewSubmission failed; ignoring) ${e2.message.slice(0, 200)}`);
      }
    }
  }
}

async function repurposeBlockingVersion(api, appId, version, marketing) {
  await cancelOpenReviewSubmissions(api, appId);
  if (version.versionString === marketing) {
    console.log(`  rejected version is already at ${marketing} — reusing in place.`);
    return { ...version };
  }
  console.log(`  PATCH appStoreVersion id=${version.id}: versionString ${version.versionString} -> ${marketing}`);
  try {
    await api('PATCH', `/v1/appStoreVersions/${version.id}`, {
      data: {
        type: 'appStoreVersions',
        id: version.id,
        attributes: { versionString: marketing },
      },
    });
    console.log(`  ✓ repurposed rejected slot as ${marketing}`);
  } catch (e) {
    throw new Error(
      `Could not rename rejected version ${version.versionString} -> ${marketing}: ${e.message}\n` +
        `Please resolve it manually in App Store Connect and re-run.`,
    );
  }
  return { ...version, versionString: marketing };
}

// Apple's API ties a reviewSubmissionItem to the appStoreVersion it was first
// submitted with. When that submission ends in a final state (REJECTED /
// COMPLETE / CANCELED / etc.), the version stays "attached" to it — so a
// subsequent POST /v1/reviewSubmissionItems for the same version against a
// NEW submission returns 409 ITEM_PART_OF_ANOTHER_SUBMISSION. The fix is to
// delete the stale item from the prior submission first.
// Reproduced in run 25897530001 (1.0.2 attempt) against submission
// b5db02aa-b486-4e81-80d2-cea82e9763bd.
const PRUNABLE_SUBMISSION_STATES = new Set([
  'COMPLETE',
  'CANCELED',
  'CANCELLING',
  'ACCEPTED',
  'REJECTED',
  'DEVELOPER_REJECTED',
]);

async function freeVersionFromStaleSubmission(api, versionId, otherRsId) {
  let otherState = '(unknown)';
  try {
    const other = await api('GET', `/v1/reviewSubmissions/${otherRsId}`);
    otherState = other.data?.attributes?.state || '(missing)';
  } catch (e) {
    console.log(`  (could not GET reviewSubmission ${otherRsId}: ${e.message.slice(0, 160)})`);
  }
  console.log(`  conflicting reviewSubmission ${otherRsId} state=${otherState}`);
  if (!PRUNABLE_SUBMISSION_STATES.has(otherState)) {
    throw new Error(
      `Version ${versionId} is still attached to reviewSubmission ${otherRsId} ` +
        `which is in state=${otherState} (not in a prunable state). ` +
        `Cancel or resolve that submission in App Store Connect and re-run.`,
    );
  }
  const items = await api('GET', `/v1/reviewSubmissions/${otherRsId}/items`);
  const target = (items.data || []).find(
    (it) => it.relationships?.appStoreVersion?.data?.id === versionId,
  );
  if (!target) {
    console.log(
      `  (no reviewSubmissionItem for version ${versionId} in ${otherRsId}; the API claim and the item list disagree — proceeding with retry anyway)`,
    );
    return;
  }
  console.log(`  DELETE reviewSubmissionItem ${target.id} (free version from ${otherRsId})`);
  await api('DELETE', `/v1/reviewSubmissionItems/${target.id}`);
}

async function submitForReview(api, appId, versionId) {
  console.log(`  fetch existing review submissions...`);
  const existing = await api(
    'GET',
    `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=${PLATFORM}&filter[state]=READY_FOR_REVIEW,WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES`,
  );
  let rsId;
  const inFlight = (existing.data || [])[0];
  if (inFlight) {
    rsId = inFlight.id;
    console.log(`  reuse reviewSubmission id=${rsId} state=${inFlight.attributes.state}`);
    if (['WAITING_FOR_REVIEW', 'IN_REVIEW'].includes(inFlight.attributes.state)) {
      console.log(`  already submitted, nothing to do`);
      return;
    }
  } else {
    const created = await api('POST', '/v1/reviewSubmissions', {
      data: {
        type: 'reviewSubmissions',
        attributes: { platform: PLATFORM },
        relationships: { app: { data: { type: 'apps', id: appId } } },
      },
    });
    rsId = created.data.id;
    console.log(`  created reviewSubmission id=${rsId} state=${created.data.attributes.state}`);
  }
  const items = await api('GET', `/v1/reviewSubmissions/${rsId}/items`);
  const hasVersion = (items.data || []).some(
    (it) => it.relationships?.appStoreVersion?.data?.id === versionId,
  );
  if (!hasVersion) {
    console.log(`  add reviewSubmissionItem (versionId=${versionId})`);
    const itemBody = {
      data: {
        type: 'reviewSubmissionItems',
        relationships: {
          reviewSubmission: { data: { type: 'reviewSubmissions', id: rsId } },
          appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } },
        },
      },
    };
    try {
      await api('POST', '/v1/reviewSubmissionItems', itemBody);
    } catch (e) {
      const detail = String(e.message);
      const m = detail.match(/already added to another reviewSubmission with id ([0-9a-fA-F-]+)/);
      if (!m) throw e;
      const otherRsId = m[1];
      console.log(`  ITEM_PART_OF_ANOTHER_SUBMISSION → attempt to free version from ${otherRsId}`);
      await freeVersionFromStaleSubmission(api, versionId, otherRsId);
      console.log(`  retry POST reviewSubmissionItems`);
      await api('POST', '/v1/reviewSubmissionItems', itemBody);
    }
  }
  console.log(`  PATCH submitted=true`);
  await api('PATCH', `/v1/reviewSubmissions/${rsId}`, {
    data: { type: 'reviewSubmissions', id: rsId, attributes: { submitted: true } },
  });
  const final = await api('GET', `/v1/reviewSubmissions/${rsId}`);
  console.log(`  final state=${final.data.attributes.state} submittedDate=${final.data.attributes.submittedDate || ''}`);
}

(async () => {
  const keyId = process.env.APPSTORE_CONNECT_KEY_ID;
  const issuerId = process.env.APPSTORE_CONNECT_ISSUER_ID;
  if (!keyId || !issuerId) throw new Error('Set APPSTORE_CONNECT_KEY_ID and APPSTORE_CONNECT_ISSUER_ID');
  const privateKey = resolvePrivateKey();

  const marketing = readMarketingVersion();
  const buildNumber = process.env.IOS_BUILD_NUMBER ? String(process.env.IOS_BUILD_NUMBER).trim() : null;
  const whatsNew = readWhatsNew();

  console.log(`bundleId=${BUNDLE_ID} marketing=${marketing} build=${buildNumber || '(latest)'}`);
  console.log(`whatsNew (${whatsNew.length} chars):\n  ${whatsNew.slice(0, 120).replace(/\n/g, ' / ')}...`);

  const api = makeAscClient({ keyId, issuerId, privateKey });

  console.log('\n[1] Find app...');
  const app = await findApp(api, BUNDLE_ID);
  if (!app) throw new Error(`App not found for bundleId=${BUNDLE_ID}`);
  console.log(`  appId=${app.id} name="${app.attributes.name}"`);

  console.log('\n[1b] Sync App Info localization...');
  await ensureAppInfoLocalization(api, app.id);

  console.log('\n[2] Pre-check existing version state...');
  let versions = await listVersions(api, app.id, 50);
  const liveVersion = versions.find((v) => v.platform === PLATFORM && v.appStoreState === 'READY_FOR_SALE');
  const existingSameVersion = versions.find((v) => v.platform === PLATFORM && v.versionString === marketing);
  const SHIPPED_STATES = new Set([
    'READY_FOR_SALE',
    'PREORDER_READY_FOR_SALE',
    'REPLACED_WITH_NEW_VERSION',
  ]);
  if (existingSameVersion && SHIPPED_STATES.has(existingSameVersion.appStoreState)) {
    console.log(
      `  version ${marketing} is already ${existingSameVersion.appStoreState}.\n  Nothing to do.`,
    );
    console.log(`  -> Bump the version first for a new release.`);
    return;
  }

  // States in which the developer can still edit / repurpose the version.
  // PREPARE_FOR_SUBMISSION is included because Apple's API rejects POST
  // /v1/appStoreVersions with 409 ENTITY_ERROR.RELATIONSHIP.INVALID when
  // *any* prior version is still in PREPARE_FOR_SUBMISSION — even one with
  // a different versionString. So when bumping (e.g. 1.0.2 → 1.0.3) and the
  // old 1.0.2 was created in ASC but never advanced past PREPARE_FOR_SUBMISSION,
  // we must rename it in place rather than try to POST a sibling.
  const DEVELOPER_TURN_STATES = new Set([
    'REJECTED',
    'METADATA_REJECTED',
    'DEVELOPER_REJECTED',
    'INVALID_BINARY',
    'PREPARE_FOR_SUBMISSION',
  ]);
  const APPLE_TURN_STATES = new Set([
    'WAITING_FOR_REVIEW',
    'IN_REVIEW',
    'PENDING_DEVELOPER_RELEASE',
    'PENDING_APPLE_RELEASE',
    'PROCESSING_FOR_APP_STORE',
  ]);

  // Apple-turn states broken down by what we can safely supersede:
  //   - WAITING_FOR_REVIEW: queued but Apple has NOT started reviewing yet —
  //     safe to cancel and supersede. The "we need additional info" hold
  //     puts the version here, so a new build push is the developer's clear
  //     intent to replace.
  //   - IN_REVIEW: reviewer is actively looking right now. Cancelling
  //     wastes their time and risks an unhappy reviewer. Skip with a clear
  //     log so the developer knows to wait or cancel manually.
  //   - PENDING_*_RELEASE / PROCESSING_FOR_APP_STORE: post-approval states.
  //     Cancelling would abandon an approved build. Never do this
  //     automatically.
  const SUPERSEDABLE_APPLE_STATES = new Set(['WAITING_FOR_REVIEW']);
  const ACTIVELY_IN_REVIEW_STATES = new Set([
    'IN_REVIEW',
    'PENDING_DEVELOPER_RELEASE',
    'PENDING_APPLE_RELEASE',
    'PROCESSING_FOR_APP_STORE',
  ]);

  // Semver-only guard so we never accidentally cancel a NEWER version
  // because the local package.json was downgraded.
  const cmpSemver = (a, b) => {
    const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d !== 0) return d;
    }
    return 0;
  };

  const otherBlocking = versions.filter(
    (v) =>
      v.platform === PLATFORM &&
      v.versionString !== marketing &&
      (DEVELOPER_TURN_STATES.has(v.appStoreState) || APPLE_TURN_STATES.has(v.appStoreState)),
  );
  let didRepurpose = false;
  for (const other of otherBlocking) {
    if (ACTIVELY_IN_REVIEW_STATES.has(other.appStoreState)) {
      console.log(
        `  another version ${other.versionString} is currently ${other.appStoreState} (Apple actively in review / pending release).\n  ` +
          `Skipping iOS submission for now (CI exits clean; web / Android unaffected).\n  ` +
          `If you intend to supersede this version, cancel it manually in App Store Connect and re-run.`,
      );
      return;
    }
    if (SUPERSEDABLE_APPLE_STATES.has(other.appStoreState)) {
      if (cmpSemver(marketing, other.versionString) <= 0) {
        console.log(
          `  another version ${other.versionString} is ${other.appStoreState} but local package.json marketing ${marketing} is NOT higher (semver).\n  ` +
            `Refusing to supersede — bump package.json first.`,
        );
        return;
      }
      console.log(
        `  another version ${other.versionString} is ${other.appStoreState} (Apple's queue, not yet under review).\n  ` +
          `New build ${marketing} pushed → cancelling old submission + repurposing version row.`,
      );
      await repurposeBlockingVersion(api, app.id, other, marketing);
      didRepurpose = true;
      continue;
    }
    console.log(
      `  another version ${other.versionString} is ${other.appStoreState} (developer's turn).\n  ` +
        `Re-purposing as ${marketing}...`,
    );
    await repurposeBlockingVersion(api, app.id, other, marketing);
    didRepurpose = true;
  }

  if (existingSameVersion && DEVELOPER_TURN_STATES.has(existingSameVersion.appStoreState)) {
    console.log(
      `  version ${marketing} itself is ${existingSameVersion.appStoreState} (developer's turn).\n  ` +
        `Cancelling any open review submission...`,
    );
    await cancelOpenReviewSubmissions(api, app.id);
    didRepurpose = true;
  }
  if (existingSameVersion && APPLE_TURN_STATES.has(existingSameVersion.appStoreState)) {
    console.log(
      `  version ${marketing} is already ${existingSameVersion.appStoreState} (Apple's turn).\n  Nothing to do.`,
    );
    return;
  }

  let liveVersionAfter = liveVersion;
  if (didRepurpose) {
    versions = await listVersions(api, app.id, 50);
    liveVersionAfter = versions.find((v) => v.platform === PLATFORM && v.appStoreState === 'READY_FOR_SALE') || null;
  }

  console.log('\n[3] Wait for build to be VALID...');
  const build = await pollBuildProcessing(api, app.id, marketing, buildNumber);
  console.log(`  build OK: id=${build.id} ${build.marketingVersion} (${build.buildNumber})`);

  console.log('\n[4] Ensure version exists...');
  const version = await ensureVersion(api, app.id, marketing);
  console.log(`  versionId=${version.id} state=${version.appStoreState}`);

  console.log('\n[5] Set ja localization with whatsNew...');
  const jaLoc = await ensureLocalization(api, version.id, liveVersionAfter?.id || null, whatsNew);

  console.log('\n[5b] Upload iPhone screenshots (6.7" + 6.5")...');
  const screenshotsDir = process.env.IOS_SCREENSHOTS_DIR || path.join(REPO, 'ios-screenshots');
  try {
    const r = await uploadIPhoneScreenshots(api, jaLoc.id, screenshotsDir);
    console.log(`  screenshots: uploaded=${r.uploaded} deleted=${r.deleted ?? 0} skipped=${r.skipped}`);
  } catch (e) {
    console.log(`  WARN: screenshot upload failed (continuing): ${e.message.slice(0, 400)}`);
  }

  console.log('\n[6] Link build...');
  await linkBuild(api, version.id, build.id);

  console.log('\n[7] Ensure review detail...');
  await ensureReviewDetail(api, version.id, liveVersionAfter?.id || null);

  console.log('\n[7c] Ensure age rating declaration...');
  await ensureAgeRatingDeclaration(api, app.id);

  console.log('\n[7d] Ensure content rights declaration...');
  await ensureContentRightsDeclaration(api, app.id);

  console.log('\n[7e] Ensure app categories...');
  await ensureAppCategories(api, app.id);

  console.log('\n[7b] Ensure free-tier pricing...');
  try {
    await ensureFreePricing(api, app.id);
  } catch (e) {
    console.log(`  WARN: pricing setup failed (continuing): ${e.message.slice(0, 400)}`);
  }

  console.log('\n[8] Submit for review...');
  await submitForReview(api, app.id, version.id);

  console.log('\nDONE.');
})().catch((e) => {
  console.error(`\nFATAL: ${e.message}`);
  process.exit(1);
});
