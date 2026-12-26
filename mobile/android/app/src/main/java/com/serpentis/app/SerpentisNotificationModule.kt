package com.serpentis.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class SerpentisNotificationModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "SerpentisNotification"

    @ReactMethod
    fun ensureNotificationChannels(promise: Promise) {
        try {
            ensureChannels(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CHANNEL_INIT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getPushCapabilities(promise: Promise) {
        try {
            val googleAppResId = reactContext.resources.getIdentifier(
                "google_app_id",
                "string",
                reactContext.packageName,
            )
            val result = Arguments.createMap().apply {
                putBoolean("hasGoogleServicesConfig", googleAppResId != 0)
                putBoolean("channelsInitialized", channelsCreated)
                putInt("sdkInt", Build.VERSION.SDK_INT)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("PUSH_CAPABILITIES_ERROR", e.message, e)
        }
    }

    companion object {
        @Volatile
        private var channelsCreated = false

        fun ensureChannels(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                channelsCreated = true
                return
            }

            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                ?: return

            val channels = listOf(
                NotificationChannel(
                    "serpentis_sos",
                    "Emergency SOS Alerts",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Immediate safety alerts for nearby SOS emergencies."
                    enableVibration(true)
                },
                NotificationChannel(
                    "serpentis_alerts",
                    "Environmental Hazard Alerts",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Severe heatwave, rainfall, waterlogging, and poor AQI warnings."
                    enableVibration(true)
                },
                NotificationChannel(
                    "serpentis_community",
                    "Civic Reports & Community",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = "Verification updates, comments, and badge milestones."
                },
                NotificationChannel(
                    "serpentis_general",
                    "SERPENTIS Updates",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = "General announcements from SERPENTIS."
                },
            )

            manager.createNotificationChannels(channels)
            channelsCreated = true
        }
    }
}
