# IV300 Converter R8 / ProGuard Rules — Universal Android 7.0–17 Release

# Keep custom XML views inflated via reflection
-keep public class com.iv300.converter.ui.** extends android.view.View {
    public <init>(android.content.Context);
    public <init>(android.content.Context, android.util.AttributeSet);
    public <init>(android.content.Context, android.util.AttributeSet, int);
}
-keep class com.iv300.converter.ui.** { *; }

# Keep MediaCodec / EGL pipeline, WorkManager workers, ForegroundService & models intact
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.iv300.converter.engine.** { *; }
-keep class com.iv300.converter.service.** { *; }
-keep class com.iv300.converter.model.** { *; }
-keep class com.iv300.converter.data.** { *; }
-keep class com.iv300.converter.hardware.** { *; }
-keep class com.iv300.converter.auth.** { *; }
-keep class com.iv300.converter.audio.** { *; }

# Keep WorkManager worker constructors
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Keep Credential Manager & Google Identity reflection hooks
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-dontwarn androidx.credentials.**
-dontwarn com.google.android.libraries.identity.googleid.**

# Preserve Kotlin metadata for coroutines / DataStore / enums
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}

# Keep bundled FFmpegKit 16KB full-GPL JNI classes & callbacks intact
-keep class com.arthenica.ffmpegkit.** { *; }
-keep class com.arthenica.smartexception.** { *; }
-dontwarn com.arthenica.ffmpegkit.**
-dontwarn com.arthenica.smartexception.**
