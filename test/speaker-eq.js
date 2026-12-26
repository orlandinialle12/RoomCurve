const assert=require('node:assert/strict'), eq=require('../app/speaker-eq'), dsp=require('../app/dsp');
const filters=eq.parse('Filter 1: ON PK Fc 670 Hz Gain -3 dB Q 4\nPK 1820 .85 +1.5');
const bank={on:true,byChannel:{0:filters,1:filters,3:filters}};
const preset=dsp.defPreset(), channels=[0,1,2,3,4,5];
preset.ch[0].peq=[{type:'peaking',f:120,q:1,g:-1}];
const baseline=JSON.stringify(preset);
for(const rate of [44100,48000,96000]){
 const {preset:p,margin}=eq.apply(preset,bank,channels,rate);
 assert.equal(margin,1.5);
 const config=dsp.engineConfig(p,{layout:'5.1',fs:rate});
 assert.deepEqual(config.Ch.slice(0,6).map(x=>x.Peq.length),[3,2,0,0,0,0]);
 assert.equal(JSON.stringify(preset),baseline);
 assert.equal(eq.apply(preset,{...bank,on:false},channels,rate).preset,preset);
}
for(const invalid of ['PK 0 1 3','PK 1000 1 13','Preamp: -3 dB','PK 300 1 3\nPK 300 1 3','PK 200 0 -3','Filter 1: ON PK Fc 1 kHz Gain 12 dB','PK 1500 1 +Infinity'])assert.throws(()=>eq.parse(invalid));
assert.equal(eq.apply(preset,bank,channels,3000).margin,0);
console.log('Speaker EQ PASS');
