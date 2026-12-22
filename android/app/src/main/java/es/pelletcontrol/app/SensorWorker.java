package es.pelletcontrol.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Tarea periódica (cada 15 min, el mínimo de Android) que lee los sensores SwitchBot con la app cerrada,
 * guarda las lecturas para que la app las recoja y avisa cuando la casa empieza a calentarse.
 */
public class SensorWorker extends Worker {

    static final String PREFS = "pc_background_sensors";
    static final String CHANNEL = "caldera";
    private static final int MAX_STORED = 3000;
    private static final long MAX_GAP_MS = 45 * 60_000L;

    public SensorWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        SharedPreferences p = getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String token = p.getString("token", "");
        String secret = p.getString("secret", "");
        if (token.isEmpty() || secret.isEmpty()) {
            // Sin sensores, la tarea solo vigila los avisos de la tolva y del cenicero (con el consumo medio).
            photoCheck(getApplicationContext(), p, null);
            ashCheck(getApplicationContext(), p, null);
            return Result.success();
        }
        Boolean plugOn = null;
        try {
            JSONArray ids = new JSONArray(p.getString("deviceIds", "[]"));
            JSONArray indoor = new JSONArray(p.getString("indoorIds", "[]"));
            JSONArray stored = new JSONArray(p.getString("readings", "[]"));
            String now = iso(new Date());
            double sum = 0;
            int n = 0;
            Double outdoorTemp = null;
            boolean upper = p.getBoolean("upperSign", false);
            for (int i = 0; i < ids.length(); i++) {
                String id = ids.getString(i);
                JSONObject body = null;
                try {
                    body = status(id, token, secret, upper);
                } catch (AuthException e) {
                    // La documentación oficial se contradice sobre las mayúsculas de la firma: prueba la otra variante.
                    try {
                        body = status(id, token, secret, !upper);
                        upper = !upper;
                        p.edit().putBoolean("upperSign", upper).apply();
                    } catch (Exception ignored) {
                    }
                } catch (Exception ignored) {
                }
                if (body == null || !body.has("temperature")) continue;
                JSONObject r = new JSONObject();
                r.put("at", now);
                r.put("deviceId", id);
                r.put("temperature", body.getDouble("temperature"));
                r.put("humidity", body.has("humidity") ? body.getDouble("humidity") : JSONObject.NULL);
                r.put("battery", body.has("battery") ? body.getDouble("battery") : JSONObject.NULL);
                stored.put(r);
                if (contains(indoor, id)) {
                    sum += body.getDouble("temperature");
                    n++;
                } else {
                    outdoorTemp = body.getDouble("temperature");
                }
            }
            // Si la app lleva mucho sin abrirse, descarta lo más antiguo.
            while (stored.length() > MAX_STORED) stored.remove(0);
            SharedPreferences.Editor e = p.edit().putString("readings", stored.toString());

            // Enchufe con medidor: el quemador está funcionando si consume por encima del umbral.
            String plugId = p.getString("plugId", "");
            boolean usePlug = !plugId.isEmpty();
            if (usePlug) {
                Double watts = null;
                try {
                    watts = plugWatts(status(plugId, token, secret, upper));
                } catch (Exception ignored) {
                }
                if (watts != null) {
                    JSONArray plug = new JSONArray(p.getString("plugReadings", "[]"));
                    JSONObject r = new JSONObject();
                    r.put("at", now);
                    r.put("watts", Math.round(watts * 10) / 10.0);
                    plug.put(r);
                    while (plug.length() > MAX_STORED) plug.remove(0);
                    e.putString("plugReadings", plug.toString());
                    double thr = Double.longBitsToDouble(p.getLong("plugThresholdW", Double.doubleToLongBits(30.0)));
                    boolean wasOn = p.getBoolean("plugOn", false);
                    boolean on = watts >= thr;
                    if (on && !wasOn && p.getBoolean("notify", false)) {
                        notifyStart(getApplicationContext(), "La caldera ha arrancado",
                                String.format(new Locale("es", "ES"), "El enchufe de la caldera marca %.0f W. Medido por el enchufe SwitchBot.", watts));
                    }
                    e.putBoolean("plugOn", on).putBoolean("heating", on);
                    plugOn = on;
                    PelletWidget.savePlug(getApplicationContext(), watts, on);
                }
            }

            if (n > 0 && !usePlug) {
                double avg = sum / n;
                long t = System.currentTimeMillis();
                long lastAt = p.getLong("lastAt", 0);
                double lastAvg = Double.longBitsToDouble(p.getLong("lastAvg", Double.doubleToLongBits(avg)));
                boolean heating = p.getBoolean("heating", false);
                double threshold = Double.longBitsToDouble(p.getLong("threshold", Double.doubleToLongBits(0.5)));
                if (lastAt > 0 && t - lastAt <= MAX_GAP_MS) {
                    double rate = (avg - lastAvg) / ((t - lastAt) / 3_600_000.0);
                    if (rate >= threshold && !heating) {
                        heating = true;
                        if (p.getBoolean("notify", false)) notifyStart(avg, avg - lastAvg);
                    } else if (rate <= 0 && heating) {
                        heating = false;
                    }
                }
                e.putLong("lastAt", t).putLong("lastAvg", Double.doubleToLongBits(avg)).putBoolean("heating", heating);
            }
            e.apply();
            photoCheck(getApplicationContext(), p, plugOn);
            ashCheck(getApplicationContext(), p, plugOn);
            if (n > 0 || outdoorTemp != null) PelletWidget.saveTemps(getApplicationContext(), n > 0 ? sum / n : null, outdoorTemp);
        } catch (Exception ignored) {
            return Result.retry();
        }
        return Result.success();
    }

    /**
     * Aviso de foto de la tolva. La app deja dicho cuántos kg faltan por quemar para pedir la foto; aquí se
     * descuenta lo quemado desde la última pasada: con el enchufe, el tiempo de quemador encendido × kg por
     * hora; sin lectura del enchufe, el consumo medio diario. Cada aviso (pcKey) se envía una sola vez.
     */
    static void photoCheck(Context ctx, SharedPreferences p, Boolean plugOn) {
        if (!p.getBoolean("pcEnabled", false)) return;
        String key = p.getString("pcKey", "");
        if (key.isEmpty() || key.equals(p.getString("pcNotified", ""))) return;
        long now = System.currentTimeMillis();
        double burned = p.getFloat("pcBurned", 0f)
                + burnedSince(now, p.getLong("pcLastRun", now), p.getFloat("pcKgPerHour", 0f), p.getFloat("pcKgPerDay", 0f), plugOn);
        SharedPreferences.Editor e = p.edit().putFloat("pcBurned", (float) burned).putLong("pcLastRun", now);
        float remaining = p.getFloat("pcRemainingKg", 0f);
        if (remaining > 0 && burned >= remaining) {
            notifyPhoto(ctx, p.getFloat("pcFrom", 0f), p.getFloat("pcTarget", 0f));
            e.putString("pcNotified", key);
        }
        e.apply();
    }

    /** kg quemados desde la última pasada: por el enchufe si se ha podido leer; si no, por el consumo medio. */
    private static double burnedSince(long now, long lastRun, double perHour, double perDay, Boolean plugOn) {
        double elapsedH = Math.max(0, now - lastRun) / 3_600_000.0;
        // Una lectura del enchufe cubre como mucho media hora, igual que en la app.
        if (plugOn != null && perHour > 0) return plugOn ? Math.min(elapsedH, 0.5) * perHour : 0;
        return elapsedH / 24.0 * perDay;
    }

    /**
     * Aviso del cenicero al llegar al porcentaje elegido. Descuenta lo quemado igual que el de la foto. Si la app
     * ya lo calculó como alcanzado (0 kg por quemar), avisa en esta pasada. Una sola vez por vaciado y porcentaje.
     */
    static void ashCheck(Context ctx, SharedPreferences p, Boolean plugOn) {
        if (!p.getBoolean("acEnabled", false)) return;
        String key = p.getString("acKey", "");
        float alertKg = p.getFloat("acAlertKg", 0f);
        if (key.isEmpty() || alertKg <= 0 || key.equals(p.getString("acNotified", ""))) return;
        long now = System.currentTimeMillis();
        double burned = p.getFloat("acBurned", 0f)
                + burnedSince(now, p.getLong("acLastRun", now), p.getFloat("acKgPerHour", 0f), p.getFloat("acKgPerDay", 0f), plugOn);
        SharedPreferences.Editor e = p.edit().putFloat("acBurned", (float) burned).putLong("acLastRun", now);
        if (burned >= p.getFloat("acRemainingKg", 0f)) {
            notifyAsh(ctx, (p.getFloat("acStartKg", 0f) + burned) / alertKg * 100);
            e.putString("acNotified", key);
        }
        e.apply();
    }

    static void notifyAsh(Context ctx, double percent) {
        Locale es = new Locale("es", "ES");
        long pct = Math.round(percent);
        String title = pct >= 100 ? "El cenicero está lleno" : String.format(es, "El cenicero está al %d %%", pct);
        String text = "Calculado con el pellet quemado desde el último vaciado. Cuando lo vacíes, apúntalo en la app para volver a contar.";
        notify(ctx, 1003, title, text);
    }

    static void notifyPhoto(Context ctx, float from, float to) {
        String text = String.format(new Locale("es", "ES"),
                "El nivel calculado ha bajado de %.0f %% a unos %.0f %% sin ninguna lectura. Una foto lo corrige y afina el cálculo.", from, to);
        notify(ctx, 1002, "Toca comprobar la tolva con una foto", text);
    }

    /** Igual que plugWatts() de la app: power en W (Plug Mini EU) o tensión × corriente en mA (US/JP). */
    static Double plugWatts(JSONObject b) {
        if (b == null) return null;
        Object p = b.opt("power");
        if (p instanceof Number) return Math.max(0, ((Number) p).doubleValue());
        Object v = b.opt("voltage");
        Object i = b.opt("electricCurrent");
        if (v instanceof Number && i instanceof Number) {
            return Math.max(0, ((Number) v).doubleValue() * ((Number) i).doubleValue() / 1000.0);
        }
        return null;
    }

    private static boolean contains(JSONArray a, String v) throws Exception {
        for (int i = 0; i < a.length(); i++) if (a.getString(i).equals(v)) return true;
        return false;
    }

    private static String iso(Date d) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(d);
    }

    static class AuthException extends Exception {
    }

    private static JSONObject status(String id, String token, String secret, boolean upper) throws Exception {
        long t = System.currentTimeMillis();
        String nonce = UUID.randomUUID().toString();
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String sign = Base64.encodeToString(mac.doFinal((token + t + nonce).getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        if (upper) sign = sign.toUpperCase(Locale.ROOT);

        HttpURLConnection c = (HttpURLConnection) new URL("https://api.switch-bot.com/v1.1/devices/" + id + "/status").openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(15000);
        c.setRequestProperty("Authorization", token);
        c.setRequestProperty("sign", sign);
        c.setRequestProperty("nonce", nonce);
        c.setRequestProperty("t", String.valueOf(t));
        c.setRequestProperty("Content-Type", "application/json; charset=utf8");
        int code = c.getResponseCode();
        if (code == 401 || code == 403) throw new AuthException();
        if (code >= 400) throw new Exception("HTTP " + code);
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
        }
        JSONObject json = new JSONObject(sb.toString());
        if (json.optInt("statusCode") != 100) throw new Exception("SwitchBot " + json.optInt("statusCode"));
        return json.getJSONObject("body");
    }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Caldera", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Avisos de la caldera, de la tolva y del cenicero");
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }

    /** Notificación «la caldera parece haber arrancado». También la usa la app para enviar una prueba. */
    static void notifyStart(Context ctx, String title, String text) {
        notify(ctx, 1001, title, text);
    }

    static void notify(Context ctx, int id, String title, String text) {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        ensureChannel(ctx);
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_pc_foreground)
                .setColor(0xFF2C3A29)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(pi)
                .setAutoCancel(true);
        NotificationManagerCompat.from(ctx).notify(id, b.build());
    }

    private void notifyStart(double temp, double rise) {
        String text = String.format(new Locale("es", "ES"),
                "La casa ha subido %.1f °C en el último cuarto de hora (ahora %.1f °C). Estimación por la temperatura interior.", rise, temp);
        notifyStart(getApplicationContext(), "La caldera parece haber arrancado", text);
    }
}
