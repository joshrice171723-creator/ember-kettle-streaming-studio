process.env.EMBER_BASELINE_FOLDER = process.env.EMBER_BASELINE_FOLDER || 'C:/Users/joshr/AppData/Local/WoW Broadcast/Live2D/Rig-before-recorded-baseline-20261128';
if (process.argv.includes('--after')) process.env.EMBER_PROBE_VARIANT = 'after';
process.env.EMBER_PROBE_OUTPUT = process.env.EMBER_PROBE_OUTPUT || (process.argv.includes('--neck')
  ? 'C:/Users/joshr/AppData/Local/Temp/ember-neck-atlas-after-20261128'
  : process.argv.includes('--isolate')
  ? 'C:/Users/joshr/AppData/Local/Temp/ember-neck-isolation-20261128'
  : process.argv.includes('--after')
  ? 'C:/Users/joshr/AppData/Local/Temp/ember-face-neck-after-20261128'
  : 'C:/Users/joshr/AppData/Local/Temp/ember-face-neck-baseline-20261128');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const source = readFileSync(join(__dirname, 'turn-replay.cjs'), 'utf8');
const prefix = source.slice(0, source.indexOf('async function main() {'));
const probe = String.raw`
async function main() {
 const directory = process.env.EMBER_PROBE_OUTPUT;
 await fs.mkdir(directory, {recursive:true});
 const variant = process.argv.includes('--neck') ? 'neck-candidate' : process.env.EMBER_PROBE_VARIANT || 'before';
 snapshots[variant] = await freezeInputs(variant);
 if (process.argv.includes('--neck')) {
  const candidate = snapshots[variant].get('/deform.mjs');
  const atlas = snapshots[variant].get('/model/Ember Kettle.2048/texture_00.png');
  snapshots[variant] = await freezeInputs('before');
  snapshots[variant].set('/deform.mjs', candidate);
  snapshots[variant].set('/model/Ember Kettle.2048/texture_00.png', atlas);
 }
 const deform = snapshots[variant].get('/deform.mjs');
 const original = deform.body.toString();
 const marker = 'return visibility * animationOpacity;';
 assert.ok(original.includes(marker));
 if (!process.argv.includes('--eyes') && !process.argv.includes('--neck')) {
  deform.body = Buffer.from(original.replace(marker, 'return ((window.__hideNeck && part.neck) || (window.__onlyBody && (part.neck || part.torso || part.jewelry) && !window.__onlyBody.includes(part.name)) ? 0 : 1) * visibility * animationOpacity;'));
 }
 const browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 try {
  const entry=await makePage(browser,variant,{width:frameWidth,height:frameHeight},{});
  const poses=[
  ['eye-center',{ParamEyeBallY:0}], ['eye-up',{ParamEyeBallY:1}], ['eye-down',{ParamEyeBallY:-1}],
  ['eye-up-pitch',{ParamEyeBallY:1,ParamAngleY:25}], ['eye-down-pitch',{ParamEyeBallY:-1,ParamAngleY:25}],
  ['eye-up-squint',{ParamEyeBallY:1,ParamEyeLOpen:.5,ParamEyeROpen:.5}],
  ['eyes-closed',{ParamEyeLOpen:0,ParamEyeROpen:0}],
  ['neck-90-up',{ParamAngleX:90,ParamAngleY:28}],
  ['neck-70-up',{ParamAngleX:70,ParamAngleY:28}],
  ['neck-90-flat',{ParamAngleX:90}],
  ['neck-minus90-up',{ParamAngleX:-90,ParamAngleY:28}],
  ['neck-neutral',{}],
  ['neck-90-shoulders',{ParamAngleX:90,ParamAngleY:22,ParamShoulderLeft:.6,ParamShoulderRight:-.4,ParamBodyAngleZ:3}],
  ['neck-minus90-shoulders',{ParamAngleX:-90,ParamAngleY:22,ParamShoulderLeft:-.4,ParamShoulderRight:.6,ParamBodyAngleZ:-3}]
  ];
  if (process.argv.includes('--isolate')) {
   const pose = {ParamAngleX:90,ParamAngleY:28};
   const parts = [[], ['Neck_and_Chest_Underpaint'], ['Shirt_and_Waistcoat'], ['Chain'], ['Pendant']];
   for (const only of parts) {
    await entry.page.evaluate(v => window.__onlyBody=v, only);
    const result = await render(entry.page,pose);
    await fs.writeFile(path.join(directory,(only[0] || 'no-body')+'.png'),result.image);
    console.log(only[0] || 'no-body');
   }
   assert.equal(entry.errors.length,0,entry.errors.join('; '));
   return;
  }
  for(const [name,pose] of poses){
   if (process.argv.includes('--eyes') && name.startsWith('neck')) continue;
   if (process.argv.includes('--neck') && !name.startsWith('neck')) continue;
   for(const hide of name.startsWith('neck') && !process.argv.includes('--neck')?[false,true]:[false]) {
    await entry.page.evaluate(h=>window.__hideNeck=h,hide);
    const result=await render(entry.page,pose);
    await fs.writeFile(path.join(directory,name+(hide?'-no-front-neck':'')+'.png'),result.image);
   }
   console.log(name);
  }
  assert.equal(entry.errors.length,0,entry.errors.join('; '));
 } finally {await browser.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
`;
new Function('require','__dirname','__filename',prefix+probe)(require,__dirname,__filename);
