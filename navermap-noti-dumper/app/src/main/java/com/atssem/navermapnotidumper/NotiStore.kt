package com.atssem.navermapnotidumper

import android.os.Handler
import android.os.Looper
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** 화면에 표시할 덤프 1건 (메모리에만 유지). */
data class DumpEntry(
    val id: Int,
    val kind: String,   // POSTED / ACTIVE / REMOVED
    val time: String,   // HH:mm:ss.SSS
    val body: String
)

/**
 * 메모리 전용 저장소. 파일·DB·네트워크에 아무것도 쓰지 않는다.
 * 같은 내용(해시)의 덤프는 한 번만 남긴다.
 */
object NotiStore {
    const val TARGET_PACKAGE = "com.nhn.android.nmap"
    private const val MAX_ENTRIES = 200

    private val entries = ArrayList<DumpEntry>()
    private val seenHashes = HashSet<Int>()
    private val main = Handler(Looper.getMainLooper())
    private val listeners = ArrayList<() -> Unit>()
    private var nextId = 1
    private val timeFmt = SimpleDateFormat("HH:mm:ss.SSS", Locale.KOREA)

    /** @return 새로 추가되었으면 true (중복이면 false) */
    @Synchronized
    fun add(kind: String, body: String): Boolean {
        val hash = body.hashCode()
        if (!seenHashes.add(hash)) return false
        val id = nextId++
        val time = timeFmt.format(Date())
        entries.add(DumpEntry(id, kind, time, body))
        while (entries.size > MAX_ENTRIES) {
            entries.removeAt(0)
        }
        dispatch()
        return true
    }

    @Synchronized
    fun snapshot(): List<DumpEntry> = entries.toList()

    @Synchronized
    fun clear() {
        entries.clear()
        seenHashes.clear()
        dispatch()
    }

    @Synchronized
    fun register(listener: () -> Unit) {
        listeners.add(listener)
    }

    @Synchronized
    fun unregister(listener: () -> Unit) {
        listeners.remove(listener)
    }

    private fun dispatch() {
        val copy = synchronized(this) { listeners.toList() }
        if (copy.isEmpty()) return
        main.post { for (l in copy) l() }
    }
}
