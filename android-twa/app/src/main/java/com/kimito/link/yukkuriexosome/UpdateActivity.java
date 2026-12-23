package com.kimito.link.yukkuriexosome;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.ActivityResult;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * 画面の「更新する」ボタンの行き先（yukkuriexosome://update）。
 *
 * Google Play のアプリ内更新（全画面の即時更新）を開く。
 * 使えないとき（Play 以外から入れた・Play が古い・まだ配信されていない等）は
 * Google Play のアプリのページを開く。どちらでも、この画面はすぐ閉じる。
 */
public class UpdateActivity extends Activity {

    private static final int REQUEST_UPDATE = 7301;
    private static final String STATE_FLOW_STARTED = "ye_update_flow_started";
    private AppUpdateManager manager;
    /** Play の更新画面を開いたか。開いたあとに作り直されたら、結果（onActivityResult）を待つだけにする。 */
    private boolean flowStarted = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 回転などで作り直されたとき: 更新の画面をもう開いていたら結果を待つだけ。
        // 確認の途中で作り直されたときは、前の確認は捨てられているので最初から確かめ直す（空の画面を残さない）。
        if (savedInstanceState != null && savedInstanceState.getBoolean(STATE_FLOW_STARTED, false)) {
            flowStarted = true;
            return;
        }
        try {
            manager = AppUpdateManagerFactory.create(getApplicationContext());
            manager.getAppUpdateInfo()
                    .addOnSuccessListener(this::startUpdate)
                    .addOnFailureListener(e -> {
                        if (!isFinishing() && !isDestroyed()) openStoreAndFinish();
                    });
        } catch (RuntimeException e) {
            openStoreAndFinish();
        }
    }

    private void startUpdate(AppUpdateInfo info) {
        if (isFinishing() || isDestroyed()) return;
        int a = info.updateAvailability();
        boolean ready = (a == UpdateAvailability.UPDATE_AVAILABLE
                || a == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS)
                && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE);
        if (!ready) {
            openStoreAndFinish();
            return;
        }
        try {
            boolean started = manager.startUpdateFlowForResult(
                    info,
                    this,
                    AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(),
                    REQUEST_UPDATE);
            if (started) flowStarted = true;
            else openStoreAndFinish();
        } catch (Exception e) {
            openStoreAndFinish();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean(STATE_FLOW_STARTED, flowStarted);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_UPDATE) return;
        // アプリ内更新が失敗したときは Play のページへ逃がす。自分でやめた（キャンセル）ときはそのまま閉じる
        if (resultCode == ActivityResult.RESULT_IN_APP_UPDATE_FAILED) {
            openStoreAndFinish();
            return;
        }
        finish();
    }

    private void openStoreAndFinish() {
        String pkg = getPackageName();
        Intent market = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
        market.setPackage("com.android.vending");
        market.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(market);
        } catch (ActivityNotFoundException e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://play.google.com/store/apps/details?id=" + pkg))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (ActivityNotFoundException ignored) {
                // 開ける先が無い端末。何もしない（アプリはそのまま使える）
            }
        }
        finish();
    }
}
