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
    private AppUpdateManager manager;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            manager = AppUpdateManagerFactory.create(getApplicationContext());
            manager.getAppUpdateInfo()
                    .addOnSuccessListener(this::startUpdate)
                    .addOnFailureListener(e -> openStoreAndFinish());
        } catch (RuntimeException e) {
            openStoreAndFinish();
        }
    }

    private void startUpdate(AppUpdateInfo info) {
        if (isFinishing()) return;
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
            if (!started) openStoreAndFinish();
        } catch (Exception e) {
            openStoreAndFinish();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_UPDATE) finish();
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
