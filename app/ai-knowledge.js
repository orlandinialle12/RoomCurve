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
  'RoomCurve does not decode Dolby Atmos. Atmos leaves the PC as a bitstream and is decoded by the AVR.',
  'The bundled PDF user manuals are version 3.1.0 while the current application is newer. Prefer these current facts, the active app context, and the in-app guide if they conflict with the older manuals; mention a conflict instead of guessing.',
  'Do not claim that a measurement, diagnosis, device, feature, or compatibility is present unless the supplied RoomCurve context or these facts confirm it. If evidence is missing, say so and give the user a concrete check inside RoomCurve.'
].join('\n');

const hardLimits = [
  'RoomCurve NEVER corrects Dolby Atmos height channels. Atmos leaves the PC as a bitstream for the AVR. RoomCurve supports speaker layouts from 2.0 through 7.1 and up to 6 subwoofers.',
  'Calibration requires a USB measurement microphone and its calibration file. For a UMIK-1, use the _90deg file with the microphone pointing at the ceiling. Audyssey calibration microphones are not supported.',
  'The correction modes are parametric EQ, minimum-phase FIR, and mixed-phase FIR. Minimum-phase FIR corrects frequency response only, not phase. Mixed-phase FIR also corrects phase and low-frequency impulse response; its default upper frequency is 350 Hz, adjustable from 80 to 1000 Hz in Expert mode.',
  'Mixed-phase FIR adds approximately 11, 21, or 43 ms of delay, depending on the selected buffer. RoomCurve builds this filter itself; rePhase is not required.',
  'RoomCurve calculates delays, levels, and crossovers automatically from measurements. These calculations are independent of the selected FIR correction mode.',
  'Exports: biquad/PEQ for miniDSP; FIR WAV for JRiver, Roon, and HQPlayer; Equalizer APO; CamillaDSP; and PEQ for REW. There is no Audyssey export.',
  'The calculated after-correction score is capped at 97. The real score comes from the verification measurement.',
  'macOS requires BlackHole 16ch and CamillaDSP 4. The app is unsigned; on first launch use System Settings > Privacy & Security > Open Anyway.',
  'If a feature or format is not listed in the manual, say you do not know. Never invent procedures or claim support for unlisted formats. Auro-3D and 9.1.6 layouts are not listed as supported.'
].join('\n');

module.exports = {
  facts,
  hardLimits,
  manuals: fs.readFileSync(path.join(__dirname, 'ai-guide.txt'), 'utf8')
};
