package com.koaus.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.provider.Settings;
import android.view.Window;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

// 12-16a: 화면(public/koaus-app-core.js)이 부르는 작은 플러그인. 허용을 묻는 기능은 없다.
//   info()        — firebase: google-services.json 으로 Firebase 가 켜져 있는지(없으면 푸시 등록 · 구글 로그인을 부르지 않는다.
//                   켜지지 않은 채 푸시 등록을 부르면 앱이 멈춘다 — Capacitor 가 플러그인 안의 예외를 다시 던진다).
//                   notifications: 휴대폰 설정에서 KoAus 알림이 켜져 있는지. version · build · sdk.
//   setBars({dark}) — 위(상태 표시줄) · 아래(내비게이션 바) 막대의 색과 아이콘 색을 사이트의 밝은/어두운 모드에 맞춘다.
//   openNotificationSettings() — 휴대폰의 KoAus 알림 설정 화면을 연다(다음 묶음의 '알림 켜기'용. 지금 화면은 부르지 않는다).
@CapacitorPlugin(name = "KoAusNative")
public class KoAusNativePlugin extends Plugin {

    private Boolean lastDark = null;

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        r.put("firebase", firebaseReady());
        r.put("notifications", notificationsOn());
        r.put("sdk", Build.VERSION.SDK_INT);
        try {
            Context c = getContext();
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            r.put("version", pi.versionName == null ? "" : pi.versionName);
            r.put("build", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? pi.getLongVersionCode() : pi.versionCode);
        } catch (Exception e) {
            r.put("version", "");
        }
        call.resolve(r);
    }

    @PluginMethod
    public void setBars(PluginCall call) {
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        lastDark = dark;
        getActivity().runOnUiThread(() -> {
            applyBars(dark);
            call.resolve();
        });
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("설정 화면을 열지 못했습니다");
        }
    }

    // 시스템 막대 플러그인(SystemBars)이 화면 회전 · 밝기 모드 변경 때 막대 색을 테마 색으로 되돌린다 — 그 뒤에 사이트 색으로 다시 맞춘다.
    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        if (lastDark != null) {
            final boolean dark = lastDark;
            getActivity().runOnUiThread(() -> applyBars(dark));
        }
    }

    private void applyBars(boolean dark) {
        try {
            Window w = getActivity().getWindow();
            int c = dark ? Color.BLACK : Color.WHITE;
            w.getDecorView().setBackgroundColor(c);
            if (Build.VERSION.SDK_INT < 35) {
                w.setStatusBarColor(c);
                // 안드로이드 8.0 이하는 아래 막대의 단추를 어둡게 못 한다 — 흰 막대에 흰 단추가 되지 않게 그때는 색을 두지 않는다
                if (dark || Build.VERSION.SDK_INT >= 27) w.setNavigationBarColor(c);
            }
            WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(w, w.getDecorView());
            ic.setAppearanceLightStatusBars(!dark);
            ic.setAppearanceLightNavigationBars(!dark);
        } catch (Exception ignored) {
            // 색을 못 바꿔도 앱은 그대로
        }
    }

    private boolean firebaseReady() {
        try {
            Class<?> c = Class.forName("com.google.firebase.FirebaseApp");
            Object list = c.getMethod("getApps", Context.class).invoke(null, getContext());
            return list instanceof List && !((List<?>) list).isEmpty();
        } catch (Throwable t) {
            return false;
        }
    }

    private boolean notificationsOn() {
        try {
            return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        } catch (Exception e) {
            return false;
        }
    }
}
