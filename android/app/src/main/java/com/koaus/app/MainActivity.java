package com.koaus.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

// 12-16a: KoAus 안드로이드 앱 — koaus.com.au 를 그대로 띄우는 껍데기(Capacitor 8).
//   · KoAusNativePlugin(이 폴더): 화면(koaus-app-core.js)이 묻는 것 — Firebase 설정이 들어 있는지, 위아래 막대 색.
//   · 알림 채널 'koaus' 를 하나 만든다(이름은 앱 이름). 서버가 보내는 푸시는 이 채널로 온다(AndroidManifest 의 기본 채널).
//     채널을 만드는 것은 허용을 묻지 않는다. 알림 허용 창은 이 묶음에서 띄우지 않는다(사용자 12-15 "허용 문구 띄우는 작업 제외").
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KoAusNativePlugin.class);
        super.onCreate(savedInstanceState);
        createDefaultChannel();
    }

    private void createDefaultChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel("koaus", getString(R.string.app_name), NotificationManager.IMPORTANCE_HIGH);
            nm.createNotificationChannel(ch);
        } catch (Exception ignored) {
            // 채널을 못 만들어도 앱은 그대로 쓴다(알림만 기본 채널로 간다)
        }
    }
}
