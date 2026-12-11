// Verified RoomCurve facts and the complete manuals are grounding context for the local assistant.
const fs = require('fs');
const path = require('path');

const facts = [
  'RoomCurve is a PC audio room-correction application for multichannel speaker systems. It measures the room and speakers, then calculates correction filters and channel settings.',
  'The current guided workflow is: choose and start the audio output; choose the speaker layout; load a calibrated measurement microphone; set microphone levels; measure the listening positions; review the target curve and filters; save the result to a preset slot.',
  'Microphone calibration requires a measurement microphone and its calibration file. It measures several listening positions and compares the measured response with a target curve.',
  'The no-microphone workflow uses room dimensions and speaker/listening positions to estimate delays, levels, and crossovers. It cannot measure or correct the room frequency response.',
  'The DSP page edits the active preset. Turning DSP off is a real bypass: correction processing is not applied.',
  'On Windows, RoomCurve uses its native C# audio engine with WASAPI or ASIO. On Linux and macOS, it uses CamillaDSP; macOS also requires BlackHole.',
  'RoomCurve does not decode Dolby Atmos; an external receiver can decode it.',
  'The bundled PDF user manuals are version 3.1.0 while the current application is newer. Prefer these current facts, the active app context, and the in-app guide if they conflict with the older manuals; mention a conflict instead of guessing.',
  'Do not claim that a measurement, diagnosis, device, feature, or compatibility is present unless the supplied RoomCurve context or these facts confirm it. If evidence is missing, say so and give the user a concrete check inside RoomCurve.'
].join('\n');

module.exports = {
  facts,
  manuals: fs.readFileSync(path.join(__dirname, 'ai-guide.txt'), 'utf8')
};
