package com.atssem.navermapnotidumper

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Bundle
import android.provider.Settings
import android.text.method.LinkMovementMethod
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {

    // 다크 팔레트
    private val cBg = Color.parseColor("#0E1116")
    private val cSurface = Color.parseColor("#161B22")
    private val cSurface2 = Color.parseColor("#1F2731")
    private val cStroke = Color.parseColor("#2A3340")
    private val cAccent = Color.parseColor("#4DA3FF")
    private val cText = Color.parseColor("#E6EDF3")
    private val cMuted = Color.parseColor("#8B98A5")
    private val cGreen = Color.parseColor("#2ECC71")
    private val cRed = Color.parseColor("#F85149")

    private lateinit var badge: TextView
    private lateinit var dumpView: TextView
    private lateinit var countView: TextView
    private lateinit var scroll: ScrollView
    private var lastCount = -1

    private val storeListener: () -> Unit = { renderDump() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
    }

    override fun onResume() {
        super.onResume()
        NotiStore.register(storeListener)
        updateBadge()
        renderDump()
    }

    override fun onPause() {
        NotiStore.unregister(storeListener)
        super.onPause()
    }

    private fun dp(v: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics
    ).toInt()

    private fun buildUi(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(cBg)
            setPadding(dp(16), dp(12), dp(16), dp(12))
        }

        // ── 제목 + 권한 배지 ─────────────────────────────────────
        val titleRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val title = TextView(this).apply {
            text = "네이버지도 알림 덤퍼"
            setTextColor(cText)
            textSize = 19f
            setTypeface(typeface, Typeface.BOLD)
        }
        titleRow.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

        badge = TextView(this).apply {
            textSize = 12f
            setTypeface(typeface, Typeface.BOLD)
            setPadding(dp(10), dp(5), dp(10), dp(5))
        }
        titleRow.addView(badge)
        root.addView(titleRow)

        val sub = TextView(this).apply {
            text = "대상: com.nhn.android.nmap · 인터넷 권한 없음 · 메모리 전용(저장 안 함)"
            setTextColor(cMuted)
            textSize = 11f
            setPadding(0, dp(4), 0, dp(10))
        }
        root.addView(sub)

        // ── 버튼 1열 ─────────────────────────────────────────────
        val row1 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        val bSettings = makeButton("알림 접근 설정 열기", cAccent, Color.parseColor("#06121F"))
        bSettings.setOnClickListener { openListenerSettings() }
        row1.addView(bSettings, weightParams(1f, dp(6), dp(5), dp(5)))
        val bRefresh = makeButton("지금 새로고침", cSurface2, cText)
        bRefresh.setOnClickListener { refreshActive() }
        row1.addView(bRefresh, weightParams(1f, dp(6), dp(5), dp(5)))
        root.addView(row1)

        // ── 버튼 2열 ─────────────────────────────────────────────
        val row2 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        val bCopy = makeButton("복사하기", cSurface2, cText)
        bCopy.setOnClickListener { copyDump() }
        row2.addView(bCopy, weightParams(1f, dp(6), dp(5), dp(5)))
        val bShare = makeButton("공유하기", cSurface2, cText)
        bShare.setOnClickListener { shareDump() }
        row2.addView(bShare, weightParams(1f, dp(6), dp(5), dp(5)))
        val bClear = makeButton("지우기", cSurface2, cRed)
        bClear.setOnClickListener { clearDump() }
        row2.addView(bClear, weightParams(1f, dp(6), dp(5), dp(5)))
        root.addView(row2)

        countView = TextView(this).apply {
            setTextColor(cMuted)
            textSize = 11f
            setPadding(dp(2), dp(2), 0, dp(6))
        }
        root.addView(countView)

        // ── 덤프 스크롤 영역 ─────────────────────────────────────
        scroll = ScrollView(this).apply {
            isFillViewport = true
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
                setColor(cSurface)
                setStroke(dp(1), cStroke)
            }
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }
        dumpView = TextView(this).apply {
            typeface = Typeface.MONOSPACE
            setTextColor(cText)
            textSize = 11f
            setLineSpacing(0f, 1.15f)
            setTextIsSelectable(true)
            setHorizontallyScrolling(false)
        }
        box.addView(dumpView, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        scroll.addView(box, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        root.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        return root
    }

    private fun weightParams(weight: Float, left: Int, top: Int, bottom: Int): LinearLayout.LayoutParams {
        return LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, weight).apply {
            setMargins(left, top, 0, bottom)
        }
    }

    private fun makeButton(label: String, bg: Int, fg: Int): TextView {
        val shape = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            setColor(bg)
            setStroke(dp(1), if (bg == cAccent) cAccent else cStroke)
        }
        return TextView(this).apply {
            text = label
            textSize = 13f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(fg)
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(12), dp(8), dp(12))
            background = RippleDrawable(ColorStateList.valueOf(0x40FFFFFF), shape, null)
            isClickable = true
            isFocusable = true
        }
    }

    // ── 권한 상태 ────────────────────────────────────────────────

    private fun isListenerEnabled(): Boolean {
        if (NaverNotiListener.connected) return true
        val flat = try {
            Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
        } catch (t: Throwable) {
            null
        } ?: return false
        val me = ComponentName(this, NaverNotiListener::class.java)
        return flat.split(':').any { s ->
            val cn = ComponentName.unflattenFromString(s)
            cn != null && cn.packageName == me.packageName && cn.className == me.className
        }
    }

    private fun updateBadge() {
        val on = isListenerEnabled()
        badge.text = if (on) "알림 접근 권한: ON" else "알림 접근 권한: OFF"
        badge.setTextColor(if (on) Color.parseColor("#062012") else Color.WHITE)
        badge.background = GradientDrawable().apply {
            cornerRadius = dp(20).toFloat()
            setColor(if (on) cGreen else cRed)
        }
    }

    private fun openListenerSettings() {
        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            startActivity(intent)
        } catch (t: Throwable) {
            try {
                startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Throwable) {
                toast("설정 화면을 열 수 없어요")
            }
        }
    }

    // ── 버튼 동작 ────────────────────────────────────────────────

    private fun refreshActive() {
        if (!isListenerEnabled()) {
            toast("알림 접근 권한이 꺼져 있어요 — 설정에서 허용해 주세요")
        }
        val list = NaverNotiListener.activeNmapNotifications()
        if (list.isEmpty()) {
            if (isListenerEnabled()) {
                toast("활성 네이버지도 알림이 없어요 — 모의주행을 켠 뒤 다시 눌러 보세요")
            }
            renderDump()
            return
        }
        var added = 0
        for (sbn in list) {
            val body = try {
                DumpFormatter.dump(this, sbn)
            } catch (t: Throwable) {
                "덤프 실패: ${t.javaClass.name}: ${t.message}"
            }
            if (NotiStore.add("ACTIVE", body)) added++
        }
        renderDump()
        toast("활성 알림 ${list.size}건 확인 · 새 덤프 ${added}건")
    }

    private fun buildFullText(): String {
        val entries = NotiStore.snapshot()
        if (entries.isEmpty()) return ""
        val sb = StringBuilder()
        sb.append("■ 네이버지도 알림 덤프 · 총 ").append(entries.size).append("건\n")
        sb.append("■ 대상: ").append(NotiStore.TARGET_PACKAGE).append(" · 생성 ").append(DumpFormatter.fmtFull(System.currentTimeMillis())).append("\n\n")
        for (e in entries) {
            sb.append("════════════════════════════════════════\n")
            sb.append("[").append(e.id).append("] ").append(e.kind).append(" · ").append(e.time).append('\n')
            sb.append("════════════════════════════════════════\n")
            sb.append(e.body).append('\n')
            if (!e.body.endsWith("\n")) sb.append('\n')
        }
        return sb.toString()
    }

    private fun copyDump() {
        val text = buildFullText()
        if (text.isEmpty()) {
            toast("복사할 덤프가 없어요")
            return
        }
        try {
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("네이버지도 알림 덤프", text))
            toast("복사 완료 · ${text.length}자")
        } catch (t: Throwable) {
            toast("복사 실패: ${t.javaClass.simpleName}")
        }
    }

    private fun shareDump() {
        val text = buildFullText()
        if (text.isEmpty()) {
            toast("공유할 덤프가 없어요")
            return
        }
        try {
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, "네이버지도 알림 덤프")
                putExtra(Intent.EXTRA_TEXT, text)
            }
            startActivity(Intent.createChooser(send, "알림 덤프 공유"))
        } catch (t: Throwable) {
            toast("공유 화면을 열 수 없어요")
        }
    }

    private fun clearDump() {
        NotiStore.clear()
        renderDump()
        toast("덤프를 지웠어요")
    }

    // ── 화면 갱신 ────────────────────────────────────────────────

    private fun renderDump() {
        updateBadge()
        val entries = NotiStore.snapshot()
        val sb = StringBuilder()
        if (entries.isEmpty()) {
            sb.append("네이버지도 모의주행을 켠 뒤 '지금 새로고침'을 눌러 주세요.\n\n")
            sb.append("· 대상 패키지: ").append(NotiStore.TARGET_PACKAGE).append('\n')
            sb.append("· 알림 접근 권한: ").append(if (isListenerEnabled()) "ON" else "OFF — 위 '알림 접근 설정 열기' 버튼으로 허용해 주세요").append('\n')
            sb.append("· 서비스 연결: ").append(if (NaverNotiListener.connected) "연결됨" else "대기 중").append('\n')
        } else {
            for (e in entries) {
                sb.append("══ ").append(e.id).append(" · ").append(e.kind).append(" · ").append(e.time).append(" ══\n")
                sb.append(e.body)
                if (!e.body.endsWith("\n")) sb.append('\n')
                sb.append('\n')
            }
        }
        dumpView.text = sb.toString()
        countView.text = "수집 ${entries.size}건 · 실시간 수신 중 · 최근 200건까지 메모리 보관"
        if (entries.size != lastCount) {
            lastCount = entries.size
            scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
        }
    }

    private fun toast(msg: String) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    }
}
