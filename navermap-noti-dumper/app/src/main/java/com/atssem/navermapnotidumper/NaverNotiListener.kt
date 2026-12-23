package com.atssem.navermapnotidumper

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * 알림 접근 서비스.
 * 오직 com.nhn.android.nmap 패키지 알림만 덤프하고, 나머지는 즉시 무시한다.
 */
class NaverNotiListener : NotificationListenerService() {

    override fun onListenerConnected() {
        instance = this
        connected = true
        NotiStore.add("SERVICE", "알림 접근 서비스 연결됨 · 대상 패키지: ${NotiStore.TARGET_PACKAGE}")
    }

    override fun onListenerDisconnected() {
        connected = false
        if (instance === this) instance = null
    }

    override fun onDestroy() {
        connected = false
        if (instance === this) instance = null
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null || sbn.packageName != NotiStore.TARGET_PACKAGE) return
        val body = try {
            DumpFormatter.dump(this, sbn)
        } catch (t: Throwable) {
            "덤프 실패: ${t.javaClass.name}: ${t.message}"
        }
        NotiStore.add("POSTED", body)
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn == null || sbn.packageName != NotiStore.TARGET_PACKAGE) return
        val body = buildString {
            append("key          : ").append(sbn.key).append('\n')
            append("postTime     : ").append(DumpFormatter.fmtFull(sbn.postTime)).append('\n')
            append("(알림이 내려감 — 위 덤프는 남아 있음)")
        }
        NotiStore.add("REMOVED", body)
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?, rankingMap: RankingMap?, reason: Int) {
        if (sbn == null || sbn.packageName != NotiStore.TARGET_PACKAGE) return
        val body = buildString {
            append("key          : ").append(sbn.key).append('\n')
            append("postTime     : ").append(DumpFormatter.fmtFull(sbn.postTime)).append('\n')
            append("reason       : ").append(removalReason(reason))
        }
        NotiStore.add("REMOVED", body)
    }

    private fun removalReason(reason: Int): String = when (reason) {
        REASON_CLICK -> "CLICK($reason)"
        REASON_CANCEL -> "CANCEL($reason)"
        REASON_CANCEL_ALL -> "CANCEL_ALL($reason)"
        REASON_ERROR -> "ERROR($reason)"
        REASON_PACKAGE_CHANGED -> "PACKAGE_CHANGED($reason)"
        REASON_USER_STOPPED -> "USER_STOPPED($reason)"
        REASON_PACKAGE_SUSPENDED -> "PACKAGE_SUSPENDED($reason)"
        REASON_TIMEOUT -> "TIMEOUT($reason)"
        else -> reason.toString()
    }

    companion object {
        @Volatile
        var instance: NaverNotiListener? = null

        @Volatile
        var connected: Boolean = false

        /** 현재 활성 알림 중 네이버지도 것만 반환 (서비스 미연결이면 빈 목록). */
        fun activeNmapNotifications(): List<StatusBarNotification> {
            val svc = instance ?: return emptyList()
            return try {
                svc.activeNotifications?.filter { it.packageName == NotiStore.TARGET_PACKAGE } ?: emptyList()
            } catch (t: Throwable) {
                emptyList()
            }
        }
    }
}
