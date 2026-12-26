# Add project specific ProGuard / R8 rules here.
# Activated in buildTypes.release when -PENABLE_PROGUARD=true is supplied.

# SERPENTIS native Kotlin bridges & packages
-keep class com.serpentis.app.SerpentisConfigModule { *; }
-keep class com.serpentis.app.SerpentisNotificationModule { *; }
-keep class com.serpentis.app.SerpentisConfigPackage { *; }
-keepclassmembers class com.serpentis.app.** {
    @com.facebook.react.bridge.ReactMethod <methods>;
}

# MapLibre, OkHttp, Okio & WebSocket / Socket.IO runtime
-dontwarn org.maplibre.**
-keep class org.maplibre.** { *; }
-dontwarn okhttp3.**
-keep class okhttp3.** { *; }
-dontwarn okio.**
-keep class io.socket.** { *; }

# Keychain / Conceal crypto
-dontwarn com.facebook.crypto.**
-keep class com.oblador.keychain.** { *; }
-keep class com.facebook.crypto.** { *; }

# Reanimated, Worklets, Gesture Handler, Screens & SVG
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.swmansion.gesturehandler.** { *; }
-keep class com.swmansion.rnscreens.** { *; }
-keep class com.horcrux.svg.** { *; }

# Community & media native modules
-keep class com.reactnativecommunity.asyncstorage.** { *; }
-keep class com.reactnativecommunity.geolocation.** { *; }
-keep class com.imagepicker.** { *; }
-keep class com.th3rdwave.safeareacontext.** { *; }
