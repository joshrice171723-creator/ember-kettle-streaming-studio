obs = obslua
local folder = script_path()
local ffi = require("ffi")
local native=ffi.load("obs")
ffi.cdef[[
typedef bool (*forge_enum_key)(void *, size_t, void *);
void obs_enum_hotkeys(forge_enum_key, void *);
const char *obs_hotkey_get_name(const void *);
void obs_hotkey_trigger_routed_callback(size_t, bool);
void forge_sample(void *,const float *,const float *,const float *);
]]
local function log(value)
  local f=io.open(folder.."result.log","a")
  if f then f:write(value.."\n"); f:close() end
end
local function run()
  local f=io.open(folder.."request.txt","r")
  if not f then return end
  local cmd=f:read("*l")
  f:close()
  os.remove(folder.."request.txt")
  if cmd=="record" then obs.obs_frontend_recording_start()
  elseif cmd=="stop" then obs.obs_frontend_recording_stop()
  elseif cmd=="buffer" then obs.obs_frontend_replay_buffer_start()
  elseif cmd=="save" then obs.obs_frontend_replay_buffer_save()
  elseif cmd=="endbuffer" then obs.obs_frontend_replay_buffer_stop()
  elseif cmd=="plus" or cmd=="undo" or cmd=="wipe" or cmd=="unwipe" or cmd=="clip" then
    local names={plus="forge_boss_plus",undo="forge_boss_minus",wipe="forge_wipe_plus",unwipe="forge_wipe_minus",clip="ReplayBuffer.Save"}
    local id=nil
    local callback=ffi.cast("forge_enum_key",function(_,keyid,key)
      if ffi.string(native.obs_hotkey_get_name(key))==names[cmd] then id=keyid end
      return true
    end)
    native.obs_enum_hotkeys(callback,nil)
    callback:free()
    if id then native.obs_hotkey_trigger_routed_callback(id,true); native.obs_hotkey_trigger_routed_callback(id,false)
    else log("Missing hotkey "..names[cmd]) end
  elseif cmd=="testpose" then
    local bridge=ffi.load(os.getenv("LOCALAPPDATA").."/WoW Broadcast/Artwork/voice-meter.dll")
    local sample=ffi.new("float[8]",{-12,-12})
    local count=0
    local function pulse()
      bridge.forge_sample(nil,sample,sample,sample)
      count=count+1
      if count==20 then obs.timer_remove(pulse) end
    end
    obs.timer_add(pulse,80)
  elseif cmd=="status" then
    local sc=obs.obs_frontend_get_current_scene()
    local boss=obs.obs_get_source_by_name("Boss total")
    local data=obs.obs_source_get_settings(boss)
    local scene=obs.obs_scene_from_source(sc)
    local talk=obs.obs_scene_find_source(scene,"Ember talking")
    local banner=obs.obs_scene_find_source(scene,"Boss defeated")
    local wipe=obs.obs_get_source_by_name("Wipe total")
    local ws=obs.obs_source_get_settings(wipe)
    log(obs.obs_source_get_name(sc).." boss="..obs.obs_data_get_string(data,"text").." wipe="..obs.obs_data_get_string(ws,"text").." talk="..tostring(talk and obs.obs_sceneitem_visible(talk)).." banner="..tostring(banner and obs.obs_sceneitem_visible(banner)).." record="..tostring(obs.obs_frontend_recording_active()).." replay="..tostring(obs.obs_frontend_replay_buffer_active()).." live="..tostring(obs.obs_frontend_streaming_active()))
    obs.obs_data_release(ws);obs.obs_source_release(wipe)
    obs.obs_data_release(data);obs.obs_source_release(boss);obs.obs_source_release(sc)
  else
    local src=obs.obs_get_source_by_name(cmd)
    if src then obs.obs_frontend_set_current_scene(src); obs.obs_source_release(src) end
  end
  log(cmd)
end
function script_load(settings)
  obs.timer_add(run,300)
  log("ready")
end
