// Sends email through Resend's HTTP API, or prints it when no key is set.
export function createMailer({ key, from, url = 'https://api.resend.com/emails', log = console }) {
  return {
    enabled: Boolean(key && from),
    async send(to, subject, body) {
      if (!to) return false;
      if (!this.enabled) { log.info(`[email not set up] to ${to}: ${subject}\n${body}\n`); return false; }
      try {
        const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(10000), headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text: body }) });
        if (!r.ok) log.error(`Email failed with status ${r.status}`);
        return r.ok;
      } catch (e) { log.error(`Email failed: ${e.message}`); return false; }
    },
  };
}
