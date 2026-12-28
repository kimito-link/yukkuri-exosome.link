/*
 * Copyright 2020 Google Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.kimito.link.yukkuriexosome;

import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.install.model.UpdateAvailability;

public class LauncherActivity
        extends com.google.androidbrowserhelper.trusted.LauncherActivity {

    /** Play に聞く時間の上限。これを過ぎたら答えを待たずに開く（起動を遅らせすぎない）。 */
    private static final long PLAY_CHECK_TIMEOUT_MS = 1200;

    /** Play のアプリ内更新 API の答え。"available" / "none" / null（分からない）。 */
    private String playUpdate = null;
    private boolean twaLaunched = false;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable launchOnTimeout = this::launchOnce;

    @Override
    protected boolean shouldLaunchImmediately() {
        // Play に「新しい版を入手できるか」を聞いてから開く（下の onCreate）。
        return false;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Setting an orientation crashes the app due to the transparent background on Android 8.0
        // Oreo and below. We only set the orientation on Oreo and above. This only affects the
        // splash screen and Chrome will still respect the orientation.
        // See https://github.com/GoogleChromeLabs/bubblewrap/issues/496 for details.
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
        if (isFinishing()) return;
        checkPlayUpdateThenLaunch();
    }

    /**
     * Play のアプリ内更新 API で、この端末に新しい版が届いているかを確かめてから TWA を開く。
     * 答えは起動 URL の ye_play に乗せ、Web の更新案内が「審査中・未配信の版」で出ないようにする。
     * 失敗・時間切れでもふつうに開く。
     */
    private void checkPlayUpdateThenLaunch() {
        handler.postDelayed(launchOnTimeout, PLAY_CHECK_TIMEOUT_MS);
        try {
            AppUpdateManagerFactory.create(getApplicationContext())
                    .getAppUpdateInfo()
                    .addOnSuccessListener(info -> {
                        int a = info.updateAvailability();
                        if (a == UpdateAvailability.UPDATE_AVAILABLE
                                || a == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS) {
                            playUpdate = "available";
                        } else if (a == UpdateAvailability.UPDATE_NOT_AVAILABLE) {
                            playUpdate = "none";
                        }
                        launchOnce();
                    })
                    .addOnFailureListener(e -> launchOnce());
        } catch (RuntimeException e) {
            launchOnce();
        }
    }

    private void launchOnce() {
        handler.removeCallbacks(launchOnTimeout);
        if (twaLaunched || isFinishing() || isDestroyed()) return;
        twaLaunched = true;
        launchTwa();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(launchOnTimeout);
        super.onDestroy();
    }

    @Override
    protected Uri getLaunchingUrl() {
        // Get the original launch Url.
        Uri uri = super.getLaunchingUrl();
        if (uri == null) return null;
        // 起動 URL にシェルの版と Play の答えを乗せる。Web（js/app-update.js）が古い版に更新を案内し、
        // Play がまだこの端末に配っていない版（審査中・段階公開の外）では案内しないため。
        // ye_shell / ye_shell_ver は build.gradle の launchUrl にも入っているので、無いときだけ足す。
        Uri.Builder b = uri.buildUpon();
        if (uri.getQueryParameter("ye_shell") == null) {
            b.appendQueryParameter("ye_shell", "android")
                    .appendQueryParameter("ye_shell_ver", BuildConfig.VERSION_NAME);
        }
        if (playUpdate != null) b.appendQueryParameter("ye_play", playUpdate);
        return b.build();
    }
}
