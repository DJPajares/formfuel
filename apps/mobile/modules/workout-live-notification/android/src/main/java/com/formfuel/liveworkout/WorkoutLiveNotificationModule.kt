package com.formfuel.liveworkout

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class WorkoutNotificationPayload : Record {
  @Field var channelName: String = "Active workout"
  @Field var workoutTitle: String = ""
  @Field var exerciseName: String = ""
  @Field var setLabel: String = ""
  @Field var progressLabel: String = ""
  @Field var compactProgress: String = ""
  @Field var progress: Double = 0.0
  @Field var statusLabel: String = ""
  @Field var idleStatusLabel: String = ""
  @Field var restEndsAtMs: Double? = null
  @Field var deepLinkUrl: String = ""
  @Field var fallbackTitle: String = ""
  @Field var fallbackText: String = ""
}

class WorkoutLiveNotificationModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var restEndRunnable: Runnable? = null
  private var generation: Long = 0L

  override fun definition() = ModuleDefinition {
    Name("WorkoutLiveNotification")

    AsyncFunction("show") { payload: WorkoutNotificationPayload ->
      val context = appContext.reactContext ?: return@AsyncFunction
      postNotification(context, payload)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("dismiss") {
      val context = appContext.reactContext ?: return@AsyncFunction
      cancelPendingRestEnd()
      NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      handler.post { cancelPendingRestEnd() }
    }
  }

  private fun cancelPendingRestEnd() {
    generation += 1L
    restEndRunnable?.let(handler::removeCallbacks)
    restEndRunnable = null
  }

  private fun canPostNotifications(context: Context): Boolean {
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      return ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
    }
    return true
  }

  private fun postNotification(context: Context, payload: WorkoutNotificationPayload) {
    cancelPendingRestEnd()
    val currentGeneration = generation
    ensureChannel(context, payload.channelName)

    if (!canPostNotifications(context)) return
    val manager = NotificationManagerCompat.from(context)

    val now = System.currentTimeMillis()
    val restEndsAt = payload.restEndsAtMs?.toLong()
    val remainingMs = if (restEndsAt != null && restEndsAt > now) restEndsAt - now else 0L
    val isResting = remainingMs > 0L

    val isDark =
      (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
        Configuration.UI_MODE_NIGHT_YES
    val fg = Color.parseColor(if (isDark) "#F4F6FA" else "#161B26")
    val muted = Color.parseColor(if (isDark) "#9AA8C4" else "#5A657A")
    val accent =
      Color.parseColor(
        if (isResting) {
          if (isDark) "#3FD19C" else "#148F64"
        } else {
          if (isDark) "#58B4F5" else "#1A7EC4"
        }
      )

    val activeStatus = if (isResting) payload.statusLabel else payload.idleStatusLabel
    val collapsedSubtitle = "$activeStatus · ${payload.setLabel}"
    val expandedSubtitle = "${payload.workoutTitle} · ${payload.setLabel}"
    val progressValue = (payload.progress.coerceIn(0.0, 1.0) * 1000.0).toInt()
    val nowElapsed = SystemClock.elapsedRealtime()
    val chronometerBase = nowElapsed + remainingMs

    val collapsed = RemoteViews(context.packageName, R.layout.workout_notification_collapsed).apply {
      setTextViewText(R.id.workout_exercise, payload.exerciseName)
      setTextColor(R.id.workout_exercise, fg)
      setTextViewText(R.id.workout_subtitle, collapsedSubtitle)
      setTextColor(R.id.workout_subtitle, muted)

      if (isResting) {
        setViewVisibility(R.id.workout_timer, View.VISIBLE)
        setTextColor(R.id.workout_timer, accent)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
          setChronometerCountDown(R.id.workout_timer, true)
        }
        setChronometer(R.id.workout_timer, chronometerBase, null, true)
        setViewVisibility(R.id.workout_badge, View.GONE)
        setViewVisibility(R.id.workout_compact_progress, View.VISIBLE)
        setTextViewText(R.id.workout_compact_progress, payload.compactProgress)
        setTextColor(R.id.workout_compact_progress, muted)
      } else {
        setChronometer(R.id.workout_timer, nowElapsed, null, false)
        setViewVisibility(R.id.workout_timer, View.GONE)
        setViewVisibility(R.id.workout_badge, View.VISIBLE)
        setTextViewText(R.id.workout_badge, payload.compactProgress)
        setTextColor(R.id.workout_badge, accent)
        setViewVisibility(R.id.workout_compact_progress, View.GONE)
      }
    }

    val expanded = RemoteViews(context.packageName, R.layout.workout_notification_expanded).apply {
      setTextViewText(R.id.workout_status, activeStatus)
      setTextColor(R.id.workout_status, accent)
      setTextViewText(R.id.workout_progress_label, payload.progressLabel)
      setTextColor(R.id.workout_progress_label, muted)
      setTextViewText(R.id.workout_exercise, payload.exerciseName)
      setTextColor(R.id.workout_exercise, fg)
      setTextViewText(R.id.workout_subtitle, expandedSubtitle)
      setTextColor(R.id.workout_subtitle, muted)

      if (isResting) {
        setViewVisibility(R.id.workout_timer, View.VISIBLE)
        setTextColor(R.id.workout_timer, accent)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
          setChronometerCountDown(R.id.workout_timer, true)
        }
        setChronometer(R.id.workout_timer, chronometerBase, null, true)
        setViewVisibility(R.id.workout_progress_active, View.GONE)
        setViewVisibility(R.id.workout_progress_rest, View.VISIBLE)
        setProgressBar(R.id.workout_progress_rest, 1000, progressValue, false)
      } else {
        setChronometer(R.id.workout_timer, nowElapsed, null, false)
        setViewVisibility(R.id.workout_timer, View.GONE)
        setViewVisibility(R.id.workout_progress_rest, View.GONE)
        setViewVisibility(R.id.workout_progress_active, View.VISIBLE)
        setProgressBar(R.id.workout_progress_active, 1000, progressValue, false)
      }
    }

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(resolveSmallIcon(context))
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(collapsed)
      .setCustomBigContentView(expanded)
      .setContentTitle(if (isResting) payload.fallbackTitle else payload.workoutTitle)
      .setContentText(payload.fallbackText)
      .setOngoing(true)
      .setAutoCancel(false)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setUsesChronometer(false)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setColor(accent)

    buildContentIntent(context, payload.deepLinkUrl)?.let(builder::setContentIntent)

    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
      PackageManager.PERMISSION_GRANTED
    ) {
      runCatching {
        manager.notify(NOTIFICATION_ID, builder.build())
      }
    }

    // Automatically flip the notification out of the resting state when the countdown hits 0:00
    // so the Chronometer stops instead of counting into negative numbers while the process is alive.
    if (isResting) {
      val appCtx = context.applicationContext
      val finishedPayload = WorkoutNotificationPayload().apply {
        channelName = payload.channelName
        workoutTitle = payload.workoutTitle
        exerciseName = payload.exerciseName
        setLabel = payload.setLabel
        progressLabel = payload.progressLabel
        compactProgress = payload.compactProgress
        progress = payload.progress
        statusLabel = payload.idleStatusLabel
        idleStatusLabel = payload.idleStatusLabel
        restEndsAtMs = null
        deepLinkUrl = payload.deepLinkUrl
        fallbackTitle = payload.workoutTitle
        fallbackText = payload.fallbackText
      }
      val runnable = Runnable {
        if (generation != currentGeneration) return@Runnable
        postNotification(appCtx, finishedPayload)
      }
      restEndRunnable = runnable
      handler.postDelayed(runnable, remainingMs + 250L)
    }
  }

  private fun ensureChannel(context: Context, name: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = NotificationManagerCompat.from(context)
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      name.ifBlank { "Active workout" },
      NotificationManager.IMPORTANCE_DEFAULT
    ).apply {
      setSound(null, null)
      enableVibration(false)
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  private fun resolveSmallIcon(context: Context): Int {
    val metaIcon = runCatching {
      val appInfo =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          context.packageManager.getApplicationInfo(
            context.packageName,
            PackageManager.ApplicationInfoFlags.of(PackageManager.GET_META_DATA.toLong())
          )
        } else {
          @Suppress("DEPRECATION")
          context.packageManager.getApplicationInfo(
            context.packageName,
            PackageManager.GET_META_DATA
          )
        }
      appInfo.metaData?.getInt(NOTIFICATIONS_DEFAULT_ICON_META_DATA, 0) ?: 0
    }.getOrDefault(0)

    if (metaIcon != 0) return metaIcon
    return context.applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.sym_def_app_icon
  }

  private fun buildContentIntent(context: Context, url: String): PendingIntent? {
    val intent = if (url.isNotBlank()) {
      Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(context.packageName)
    } else {
      runCatching { context.packageManager.getLaunchIntentForPackage(context.packageName) }.getOrNull()
    } ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      NOTIFICATION_ID,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  companion object {
    private const val CHANNEL_ID = "live-workout"
    private const val NOTIFICATION_ID = 42001
    private const val NOTIFICATIONS_DEFAULT_ICON_META_DATA =
      "expo.modules.notifications.default_notification_icon"
  }
}
