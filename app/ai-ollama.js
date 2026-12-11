const { responseSchema } = require('./ai-core.js');

const CHAT_TIMEOUT_MS = 5 * 60 * 1000;

function chatRequest(model, messages) {
  const request = {
    model,
    stream: false,
    format: responseSchema,
    options: { temperature: 0.2, num_ctx: 8192, num_predict: 512 },
    messages
  };
  if (model.toLowerCase().startsWith('qwen3:')) request.think = false;
  return request;
}

module.exports = { chatRequest, CHAT_TIMEOUT_MS };
