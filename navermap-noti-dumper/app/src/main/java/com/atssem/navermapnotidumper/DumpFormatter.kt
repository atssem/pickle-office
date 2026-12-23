package com.atssem.navermapnotidumper

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.service.notification.StatusBarNotification
import android.text.TextUtils
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.RemoteViews
import android.widget.TextView
import java.lang.reflect.Modifier
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * StatusBarNotification 하나를 사람이 읽기 좋은 텍스트 덤프로 만든다.
 * 모든 추출은 best-effort — 어떤 필드가 막혀도 예외로 전체가 죽지 않는다.
 */
object DumpFormatter {

    private val fullFmt = SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.KOREA)

    fun fmtFull(ms: Long): String = synchronized(fullFmt) { fullFmt.format(Date(ms)) }

    fun dump(ctx: Context, sbn: StatusBarNotification): String {
        val sb = StringBuilder()
        val n = sbn.notification
        val pkg = sbn.packageName
        val pkgCtx: Context? = try {
            ctx.createPackageContext(pkg, Context.CONTEXT_IGNORE_SECURITY)
        } catch (t: Throwable) {
            null
        }
        val extras: Bundle? = try { n.extras } catch (t: Throwable) { null }
        // 네이버지도가 넣은 커스텀 Parcelable 도 읽을 수 있게 패키지 클래스로더를 붙여 본다
        if (extras != null && pkgCtx != null) {
            try {
                extras.classLoader = pkgCtx.classLoader
            } catch (t: Throwable) {
                // 무시 — 기본 클래스로더로 계속
            }
        }

        // ── 기본 필드 ──────────────────────────────────────────────
        sb.field("package", pkg)
        sb.field("key", sbn.key)
        sb.field("postTime", fmtFull(sbn.postTime) + " (" + sbn.postTime + ")")
        sb.field("isOngoing", sbn.isOngoing.toString() + " · isClearable=" + sbn.isClearable)
        sb.field("category", n.category ?: "(null)")
        sb.field("channelId", (if (Build.VERSION.SDK_INT >= 26) n.channelId else null) ?: "(null)")
        sb.field("groupKey", sbn.groupKey ?: "(null)")
        sb.field("flags", "0x" + Integer.toHexString(n.flags) + " " + flagSummary(n.flags))
        sb.field(
            "number",
            n.number.toString() + " · priority=" + n.priority + " · visibility=" + n.visibility +
                " · color=0x" + Integer.toHexString(n.color)
        )
        sb.field("tickerText", q(n.tickerText))
        sb.field("when", fmtFull(n.`when`))
        sb.field("sortKey", (n.sortKey ?: "(null)") + " · shortcutId=" + (n.shortcutId ?: "(null)"))
        sb.field("groupSummary", ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0).toString())

        // ── 주요 텍스트 요약 ───────────────────────────────────────
        sb.append("\n── 주요 텍스트 ───────────────────────\n")
        if (extras == null) {
            sb.append("  (extras null)\n")
        } else {
            val textKeys = listOf(
                "title" to "android.title",
                "title.big" to "android.title.big",
                "text" to "android.text",
                "bigText" to "android.bigText",
                "subText" to "android.subText",
                "infoText" to "android.infoText",
                "summaryText" to "android.summaryText",
                "shortcutId" to "android.shortcut.conversation"
            )
            for ((label, key) in textKeys) {
                if (extras.containsKey(key)) {
                    sb.field("  " + label, q(safeGet(extras, key)?.toString()))
                }
            }
            if (extras.containsKey("android.textLines")) {
                val arr = safeGet(extras, "android.textLines") as? Array<*>
                if (arr != null) {
                    sb.field("  textLines", "(" + arr.size + " lines)")
                    arr.forEachIndexed { i, line ->
                        sb.append("      [").append(i).append("] ").append(q(line?.toString())).append('\n')
                    }
                }
            }
        }

        // ── 아이콘 ─────────────────────────────────────────────────
        sb.append("\n── 아이콘 ───────────────────────────\n")
        sb.field("  smallIcon", iconInfo(ctx, try { n.smallIcon } catch (t: Throwable) { null }))
        sb.field("  largeIcon", iconInfo(ctx, try { n.getLargeIcon() } catch (t: Throwable) { null }))
        if (extras != null) {
            val iconKeys = listOf(
                "android.icon",
                "android.largeIcon",
                "android.largeIcon.big",
                "android.picture",
                "android.pictureIcon",
                "android.pictureContetDescription"
            )
            for (k in iconKeys) {
                if (extras.containsKey(k)) {
                    sb.field("  extras[" + k + "]", valueToString(ctx, safeGet(extras, k), 0, pkgCtx))
                }
            }
        }

        // ── extras 전체 ────────────────────────────────────────────
        sb.append("\n── extras 전체 ───────────────────────\n")
        if (extras == null) {
            sb.append("  (extras null)\n")
        } else {
            val keys = try { extras.keySet().sorted() } catch (t: Throwable) { emptyList() }
            sb.append("  키 ").append(keys.size).append("개\n")
            for (k in keys) {
                val v = safeGet(extras, k)
                val type = try { v?.javaClass?.simpleName ?: "null" } catch (t: Throwable) { "?" }
                sb.append("  [").append(k).append("] <").append(type).append("> = ")
                    .append(valueToString(ctx, v, 0, pkgCtx)).append('\n')
            }
        }

        // ── RemoteViews ────────────────────────────────────────────
        sb.append("\n── RemoteViews ───────────────────────\n")
        val contentView = try { n.contentView } catch (t: Throwable) { null }
        val bigContentView = try { n.bigContentView } catch (t: Throwable) { null }
        val headsUp = if (Build.VERSION.SDK_INT >= 24) {
            try { n.headsUpContentView } catch (t: Throwable) { null }
        } else null
        sb.append(dumpRemoteViews(ctx, pkgCtx, "contentView", contentView))
        sb.append(dumpRemoteViews(ctx, pkgCtx, "bigContentView", bigContentView))
        sb.append(dumpRemoteViews(ctx, pkgCtx, "headsUpContentView", headsUp))

        return sb.toString()
    }

    // ── 내부 도우미 ────────────────────────────────────────────────

    private fun StringBuilder.field(name: String, value: Any?) {
        append(name.padEnd(12)).append(": ").append(value ?: "(null)").append('\n')
    }

    private fun flagSummary(flags: Int): String {
        val map = LinkedHashMap<Int, String>()
        map[Notification.FLAG_ONGOING_EVENT] = "ONGOING"
        map[Notification.FLAG_NO_CLEAR] = "NO_CLEAR"
        map[Notification.FLAG_FOREGROUND_SERVICE] = "FOREGROUND_SERVICE"
        map[Notification.FLAG_AUTO_CANCEL] = "AUTO_CANCEL"
        map[Notification.FLAG_GROUP_SUMMARY] = "GROUP_SUMMARY"
        map[Notification.FLAG_LOCAL_ONLY] = "LOCAL_ONLY"
        map[Notification.FLAG_BUBBLE] = "BUBBLE"
        map[Notification.FLAG_HIGH_PRIORITY] = "HIGH_PRIORITY"
        map[Notification.FLAG_ONLY_ALERT_ONCE] = "ONLY_ALERT_ONCE"
        val names = map.entries.filter { (flags and it.key) != 0 }.map { it.value }
        return if (names.isEmpty()) "(-)" else "(" + TextUtils.join("|", names) + ")"
    }

    private fun safeGet(extras: Bundle, key: String): Any? {
        return try {
            extras.get(key)
        } catch (t: Throwable) {
            "<읽기 실패: " + t.javaClass.simpleName + ">"
        }
    }

    private fun esc(s: String, max: Int): String {
        val t = if (s.length > max) s.take(max) + "…(+" + (s.length - max) + ")" else s
        return t.replace("\\", "\\\\")
            .replace("\n", "\\n")
            .replace("\r", "\\r")
            .replace("\t", "\\t")
            .replace("\"", "\\\"")
    }

    private fun q(s: CharSequence?, max: Int = 500): String {
        if (s == null) return "(null)"
        return "\"" + esc(s.toString(), max) + "\""
    }

    private fun drawableInfo(d: Drawable?): String {
        if (d == null) return "(null)"
        return try {
            val bmp = (d as? BitmapDrawable)?.bitmap
            if (bmp != null) {
                "BitmapDrawable " + bmp.width + "x" + bmp.height + " " + bmp.config
            } else {
                d.javaClass.simpleName + " intrinsic=" + d.intrinsicWidth + "x" + d.intrinsicHeight
            }
        } catch (t: Throwable) {
            d.javaClass.simpleName
        }
    }

    private fun iconInfo(ctx: Context, icon: Icon?): String {
        if (icon == null) return "(null)"
        val typeStr = try {
            when (icon.type) {
                Icon.TYPE_BITMAP -> "BITMAP"
                Icon.TYPE_RESOURCE -> "RESOURCE(resId=0x" + Integer.toHexString(icon.resId) + ")"
                Icon.TYPE_DATA -> "DATA"
                Icon.TYPE_URI -> "URI(" + icon.uri + ")"
                Icon.TYPE_ADAPTIVE_BITMAP -> "ADAPTIVE_BITMAP"
                Icon.TYPE_URI_ADAPTIVE_BITMAP -> "URI_ADAPTIVE_BITMAP(" + icon.uri + ")"
                else -> "TYPE_" + icon.type
            }
        } catch (t: Throwable) {
            "TYPE_" + icon.type
        }
        val d = try { icon.loadDrawable(ctx) } catch (t: Throwable) { null }
        return typeStr + " · " + drawableInfo(d)
    }

    private fun valueToString(ctx: Context, v: Any?, depth: Int, pkgCtx: Context?): String {
        if (v == null) return "null"
        return try {
            when (v) {
                is CharSequence -> {
                    val s = v.toString()
                    "\"" + esc(s, 600) + "\" <" + v.javaClass.simpleName + ", len=" + v.length + ">"
                }
                is Bitmap -> "Bitmap " + v.width + "x" + v.height + " " + v.config + " bytes=" + v.byteCount
                is Icon -> iconInfo(ctx, v)
                is Drawable -> drawableInfo(v)
                is Bundle -> {
                    if (depth >= 1) {
                        "{Bundle keys=" + v.keySet().size + "}"
                    } else {
                        val keys = try { v.keySet().sorted() } catch (t: Throwable) { emptyList() }
                        "{ " + keys.joinToString("; ") { k ->
                            k + "=" + valueToString(ctx, safeGet(v, k), depth + 1, pkgCtx)
                        } + " }"
                    }
                }
                is Array<*> -> {
                    if (v.isEmpty()) "Array(0)"
                    else {
                        val shown = v.take(10).mapIndexed { i, x ->
                            "[" + i + "] " + valueToString(ctx, x, depth + 1, pkgCtx)
                        }.joinToString("; ")
                        "Array(" + v.size + ") [ " + shown + (if (v.size > 10) "; …+" + (v.size - 10) + "개" else "") + " ]"
                    }
                }
                is IntArray -> "IntArray(" + v.size + ") [" + v.take(20).joinToString(",") + (if (v.size > 20) ",…" else "") + "]"
                is LongArray -> "LongArray(" + v.size + ") [" + v.take(20).joinToString(",") + (if (v.size > 20) ",…" else "") + "]"
                is BooleanArray -> "BooleanArray(" + v.size + ") [" + v.take(20).joinToString(",") + "]"
                is FloatArray -> "FloatArray(" + v.size + ") [" + v.take(20).joinToString(",") + "]"
                is DoubleArray -> "DoubleArray(" + v.size + ") [" + v.take(20).joinToString(",") + "]"
                is ByteArray ->
                    "ByteArray(" + v.size + ")" + (if (v.size <= 32) " [" + v.joinToString(",") + "]" else "")
                is ShortArray -> "ShortArray(" + v.size + ") [" + v.take(20).joinToString(",") + "]"
                is Notification.Action -> {
                    "Action title=" + q(v.title) + " · remoteInputs=" + (v.remoteInputs?.size ?: 0) +
                        " · hasIntent=" + (v.actionIntent != null)
                }
                is PendingIntent -> "PendingIntent"
                is Intent -> "Intent(action=" + v.action + ", component=" + v.component + ", flags=0x" +
                    Integer.toHexString(v.flags) + ")"
                is Notification -> "Notification(channel=" + (if (Build.VERSION.SDK_INT >= 26) v.channelId else "?") + ")"
                is RemoteViews -> "RemoteViews(layout=0x" + Integer.toHexString(runCatching { v.layoutId }.getOrDefault(0)) + ")"
                is View -> v.javaClass.simpleName
                else -> {
                    val cls = v.javaClass.simpleName
                    val s = try { v.toString() } catch (t: Throwable) { "<toString 실패>" }
                    if (s.startsWith(cls + "@")) cls + " (toString 없음)" else cls + ": " + esc(s, 300)
                }
            }
        } catch (t: Throwable) {
            "<변환 오류: " + t.javaClass.simpleName + ": " + (t.message ?: "") + ">"
        }
    }

    private fun resName(pkgCtx: Context?, id: Int): String {
        if (id == 0) return "0x0"
        if (pkgCtx != null) {
            try {
                val name = pkgCtx.resources.getResourceName(id) // "pkg:id/xxx"
                val trimmed = name.substringAfter(':', name)
                return trimmed + "(0x" + Integer.toHexString(id) + ")"
            } catch (t: Throwable) {
                // fallthrough
            }
        }
        return "0x" + Integer.toHexString(id)
    }

    private fun dumpRemoteViews(ctx: Context, pkgCtx: Context?, label: String, rv: RemoteViews?): String {
        val sb = StringBuilder()
        if (rv == null) {
            sb.append("  ").append(label).append(" : (null)\n")
            return sb.toString()
        }
        val layoutId = try { rv.layoutId } catch (t: Throwable) { 0 }
        sb.append("  ").append(label).append(" : PRESENT · layout=").append(resName(pkgCtx, layoutId)).append('\n')

        // 1) 리플렉션으로 mActions 요약 (인플레이트 없이도 어떤 텍스트/이미지 액션이 있는지)
        try {
            val f = RemoteViews::class.java.getDeclaredField("mActions")
            f.isAccessible = true
            val actions = f.get(rv) as? List<*>
            if (actions != null) {
                sb.append("    mActions : ").append(actions.size).append("개\n")
                var i = 0
                for (a in actions) {
                    if (a == null) continue
                    sb.append("      [").append(i++).append("] ").append(describeAction(a)).append('\n')
                }
            }
        } catch (t: Throwable) {
            sb.append("    mActions : 리플렉션 실패 (").append(t.javaClass.simpleName).append(")\n")
        }

        // 2) 안전 인플레이트: 실제 뷰 트리의 TextView/ImageView 를 걸어본다
        try {
            val parent = FrameLayout(ctx)
            rv.apply(ctx, parent)
            val lines = ArrayList<String>()
            collectViews(parent, pkgCtx, 0, lines)
            sb.append("    inflate : OK · 뷰 ").append(lines.size).append("개\n")
            val limit = 80
            for (l in lines.take(limit)) sb.append("      ").append(l).append('\n')
            if (lines.size > limit) sb.append("      … +").append(lines.size - limit).append("개\n")
        } catch (t: Throwable) {
            sb.append("    inflate : 실패 — ").append(t.javaClass.simpleName).append(": ")
                .append((t.message ?: "").take(160)).append('\n')
        }
        return sb.toString()
    }

    private fun describeAction(a: Any): String {
        val sb = StringBuilder(a.javaClass.simpleName)
        val parts = ArrayList<String>()
        val seen = HashSet<String>()
        var c: Class<*>? = a.javaClass
        while (c != null && c != Any::class.java) {
            for (fld in c.declaredFields) {
                if (Modifier.isStatic(fld.modifiers) || fld.isSynthetic) continue
                if (!seen.add(fld.name)) continue
                try {
                    fld.isAccessible = true
                    val v = fld.get(a)
                    val s = when (v) {
                        null -> "null"
                        is CharSequence -> q(v.toString(), 140)
                        is Bitmap -> "Bitmap " + v.width + "x" + v.height
                        is Icon -> "Icon(type=" + v.type + ")"
                        is Array<*> -> "Array[" + v.size + "]"
                        is Boolean, is Int, is Long, is Float, is Double -> v.toString()
                        else -> v.javaClass.simpleName + (if (v is PendingIntent) "" else "")
                    }
                    parts.add(fld.name + "=" + s)
                } catch (t: Throwable) {
                    parts.add(fld.name + "=<err>")
                }
            }
            c = c.superclass
        }
        if (parts.isNotEmpty()) sb.append(" { ").append(parts.joinToString(", ")).append(" }")
        return sb.toString()
    }

    private fun collectViews(v: View, pkgCtx: Context?, depth: Int, out: MutableList<String>) {
        if (out.size > 300) return
        val idTxt = if (v.id == View.NO_ID) "" else " id=" + resName(pkgCtx, v.id)
        val vis = if (v.visibility == View.VISIBLE) "" else " [vis=" + visName(v.visibility) + "]"
        when (v) {
            is TextView -> {
                val t = try { v.text?.toString() ?: "" } catch (e: Throwable) { "<err>" }
                val extra = StringBuilder()
                if (v.maxLines > 0) extra.append(" maxLines=").append(v.maxLines)
                if (v.ellipsize != null) extra.append(" ellipsize=").append(v.ellipsize)
                out.add("TextView$idTxt$vis text=" + q(t, 200) + " (len=" + t.length + ")" + extra)
            }
            is ImageView -> {
                val d = try { v.drawable } catch (e: Throwable) { null }
                out.add("ImageView$idTxt$vis drawable=" + drawableInfo(d))
            }
            is ViewGroup -> {
                out.add(v.javaClass.simpleName + idTxt + vis + " (children=" + v.childCount + ")")
                for (i in 0 until v.childCount) {
                    collectViews(v.getChildAt(i), pkgCtx, depth + 1, out)
                }
            }
            else -> out.add("${v.javaClass.simpleName}$idTxt$vis")
        }
    }

    private fun visName(vis: Int): String = when (vis) {
        View.INVISIBLE -> "INVISIBLE"
        View.GONE -> "GONE"
        else -> vis.toString()
    }
}
