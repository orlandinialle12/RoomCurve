// RoomCurve AI assistant: strict response shape and guarded preset edits.
(function (root) {
  const filterSchema = {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['peaking', 'lowshelf', 'highshelf'] },
      f: { type: 'number' },
      g: { type: 'number' },
      q: { type: 'number' }
    },
    required: ['type', 'f', 'g', 'q'],
    additionalProperties: false
  };
  const actionSchema = {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['gain', 'delay', 'peq'] },
      channel: { type: 'integer', minimum: 0, maximum: 7 },
      value: { type: 'number' },
      filter: filterSchema
    },
    required: ['type', 'channel'],
    additionalProperties: false
  };
  const responseSchema = {
    type: 'object',
    properties: {
      answer: { type: 'string' },
      actions: { type: 'array', items: actionSchema, maxItems: 12 }
    },
    required: ['answer', 'actions'],
    additionalProperties: false
  };

  function parseResponse(content) {
    if (typeof content !== 'string' || !content.trim()) throw new Error('Il modello non ha restituito una risposta.');
    const text = content.trim().slice(0, 20000), first = text.indexOf('{'), last = text.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        const parsed = JSON.parse(text.slice(first, last + 1));
        if (typeof parsed.answer === 'string' && Array.isArray(parsed.actions) && parsed.actions.length <= 12) {
          return { answer: parsed.answer.slice(0, 20000), actions: parsed.actions, structured: true };
        }
      } catch (e) {}
    }
    return { answer: text, actions: [], structured: false };
  }

  function normalizeActions(actions, preset, allowedChannels) {
    if (!Array.isArray(actions) || actions.length > 12) throw new Error('Numero di modifiche non valido.');
    const allowed = new Set(allowedChannels || []);
    return actions.map((action, index) => {
      if (!action || typeof action !== 'object' || !Number.isInteger(action.channel) || !allowed.has(action.channel)) {
        throw new Error(`Modifica ${index + 1}: canale non valido per l'impianto selezionato.`);
      }
      const channel = action.channel, current = preset && preset.ch && preset.ch[channel];
      if (!current) throw new Error(`Modifica ${index + 1}: preset non disponibile.`);
      if (action.type === 'gain') {
        const value = action.value, old = Number(current.gain) || 0;
        if (typeof value !== 'number' || !Number.isFinite(value) || value < -30 || value > 12 || Math.abs(value - old) > 6) {
          throw new Error(`Modifica ${index + 1}: livello fuori dai limiti sicuri.`);
        }
        return { type: 'gain', channel, old, value: Math.round(value * 10) / 10 };
      }
      if (action.type === 'delay') {
        const value = action.value, old = Number(current.delay) || 0;
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 190 || Math.abs(value - old) > 20) {
          throw new Error(`Modifica ${index + 1}: ritardo fuori dai limiti sicuri.`);
        }
        return { type: 'delay', channel, old, value: Math.round(value * 100) / 100 };
      }
      if (action.type === 'peq') {
        const f = action.filter && action.filter.f, g = action.filter && action.filter.g;
        const q = action.filter && action.filter.q, type = action.filter && action.filter.type;
        if (!['peaking', 'lowshelf', 'highshelf'].includes(type) || typeof f !== 'number' || !Number.isFinite(f) || f < 20 || f > 20000 ||
            typeof g !== 'number' || !Number.isFinite(g) || g < -6 || g > 6 || typeof q !== 'number' || !Number.isFinite(q) || q < 0.1 || q > 10 ||
            (channel === 3 && f > 250)) {
          throw new Error(`Modifica ${index + 1}: filtro EQ fuori dai limiti sicuri.`);
        }
        if (!Array.isArray(current.peq) || current.peq.length >= 12) throw new Error(`Modifica ${index + 1}: il canale ha già 12 filtri EQ.`);
        return { type: 'peq', channel, filter: { type, f: Math.round(f * 10) / 10, g: Math.round(g * 10) / 10, q: Math.round(q * 100) / 100 } };
      }
      throw new Error(`Modifica ${index + 1}: tipo non supportato.`);
    });
  }

  function applyActions(preset, actions) {
    for (const action of actions) {
      const channel = preset.ch[action.channel];
      if (action.type === 'gain') channel.gain = action.value;
      else if (action.type === 'delay') {
        channel.delay = action.value;
        delete channel.dist;
      } else if (action.type === 'peq') {
        channel.peq.push({ ...action.filter, on: true });
      }
    }
  }

  const api = { responseSchema, parseResponse, normalizeActions, applyActions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RoomCurveAICore = api;
})(typeof window !== 'undefined' ? window : globalThis);
