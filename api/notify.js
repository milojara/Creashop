// Vercel Serverless Function: envía la notificación de venta a Telegram.
// El token NO está en el código: se lee de variables de entorno de Vercel
//   TELEGRAM_BOT_TOKEN  (token nuevo de BotFather)
//   TELEGRAM_CHAT_ID    (id del grupo)
// Solo responde si la petición trae un login válido de Firebase de un correo autorizado.

const FIREBASE_API_KEY = 'AIzaSyBCw5JSzi4BZoVv169ufv3dbXJA4muJ_Aw'; // clave web pública de Firebase (no es secreta)
const ALLOWED_EMAILS = ['hccreativo@gmail.com', 'saritabolivarfoto@gmail.com', 'daniela.mariaca@gmail.com'];

async function emailDelToken(idToken) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const d = await r.json();
  const u = d.users && d.users[0];
  return u && u.emailVerified ? u.email : null;
}

const limpiar = (v, max = 120) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const email = token ? await emailDelToken(token) : null;
  if (!email || !ALLOWED_EMAILS.includes(email)) return res.status(401).json({ error: 'no autorizado' });

  const { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = process.env;
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return res.status(500).json({ error: 'faltan variables de entorno' });

  const b = req.body || {};
  const precio = Number(b.finalPriceCharged) || 0;
  const texto =
    `🎉 NUEVA VENTA REGISTRADA EN CREASHOP\n\n` +
    `• Artículo: ${limpiar(b.product)}\n` +
    `• Precio cobrado: $${precio.toLocaleString('es-CO')} COP\n` +
    `• Método: ${limpiar(b.paymentMethod, 30).toUpperCase()}\n\n` +
    `👤 Cliente: ${limpiar(b.clientName)}\n` +
    `• WhatsApp: https://wa.me/57${limpiar(b.phone, 20).replace(/\D+/g, '')}`;

  const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: texto }),
  });
  return res.status(r.ok ? 200 : 502).json({ ok: r.ok });
}
