// Datas no fuso da estudante. O "dia de estudo" vira às 04:00 locais,
// para que uma revisão feita à meia-noite e meia conte no dia anterior.
export const FUSO_PADRAO = 'America/Sao_Paulo';
export const HORA_VIRADA = 4;

function partes(data, fuso) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso || FUSO_PADRAO,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(fmt.formatToParts(data).map((x) => [x.type, x.value]));
  return { ano: +p.year, mes: +p.month, dia: +p.day, hora: +p.hour, minuto: +p.minute };
}

export function fusoValido(fuso) {
  try { new Intl.DateTimeFormat('en', { timeZone: fuso }); return true; } catch { return false; }
}

/** 'AAAA-MM-DD' do dia de estudo para o instante dado. */
export function diaDeEstudo(data = new Date(), fuso = FUSO_PADRAO) {
  const d = new Date(data.getTime() - HORA_VIRADA * 3600_000);
  const p = partes(d, fuso);
  return `${p.ano}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
}

/** Instante UTC em que termina o dia de estudo atual (próxima virada às 04:00 locais). */
export function fimDoDiaDeEstudo(data = new Date(), fuso = FUSO_PADRAO) {
  const hoje = diaDeEstudo(data, fuso);
  // Procura, de hora em hora, o primeiro instante cujo dia de estudo muda.
  let t = new Date(data.getTime());
  t.setUTCMinutes(0, 0, 0);
  for (let i = 0; i < 30; i++) {
    t = new Date(t.getTime() + 3600_000);
    if (diaDeEstudo(t, fuso) !== hoje) return t;
  }
  return new Date(data.getTime() + 24 * 3600_000);
}

export function somarDias(diaStr, n) {
  const [a, m, d] = diaStr.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** 0 = domingo … 6 = sábado, para um 'AAAA-MM-DD'. */
export function diaDaSemana(diaStr) {
  const [a, m, d] = diaStr.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

/** Segunda-feira da semana do dia dado. */
export function inicioDaSemana(diaStr) {
  const dow = diaDaSemana(diaStr);
  return somarDias(diaStr, dow === 0 ? -6 : 1 - dow);
}

export function diferencaDias(a, b) {
  const pa = Date.parse(a + 'T00:00:00Z');
  const pb = Date.parse(b + 'T00:00:00Z');
  return Math.round((pb - pa) / 86400_000);
}

export function agoraISO() {
  return new Date().toISOString();
}
