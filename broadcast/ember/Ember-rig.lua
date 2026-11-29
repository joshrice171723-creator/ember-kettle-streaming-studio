obs = obslua
local ffi = require("ffi")
ffi.cdef[[
void *obs_volmeter_create(int type);
void obs_volmeter_destroy(void *meter);
void *obs_get_source_by_name(const char *name);
void obs_source_release(void *source);
bool obs_source_muted(const void *source);
bool obs_volmeter_attach_source(void *meter, void *source);
typedef void (*forge_callback)(void *, const float *, const float *, const float *);
void obs_volmeter_add_callback(void *meter, forge_callback callback, void *param);
void obs_volmeter_remove_callback(void *meter, forge_callback callback, void *param);
void forge_sample(void *, const float *, const float *, const float *);
double forge_voice_level(void);
uint64_t GetTickCount64(void);
int MultiByteToWideChar(unsigned int, unsigned long, const char *, int, wchar_t *, int);
intptr_t ShellExecuteW(void *, const wchar_t *, const wchar_t *, const wchar_t *, const wchar_t *, int);
]]

local path = script_path()
local native = ffi.load("obs")
local bridge = ffi.load(path .. "voice-meter.dll")
local kernel = ffi.load("kernel32")
local shell = ffi.load("shell32")
local voice, meter
local active = false
local generation = 0

local function wide(text)
  local result = ffi.new("wchar_t[?]", #text + 1)
  kernel.MultiByteToWideChar(65001, 0, text, -1, result, #text + 1)
  return result
end

local function release()
  if not active then return end
  active = false
  os.remove(path .. "active.txt")
  if meter ~= nil then
    native.obs_volmeter_remove_callback(meter, bridge.forge_sample, nil)
    native.obs_volmeter_destroy(meter)
    meter = nil
  end
  if voice ~= nil then native.obs_source_release(voice); voice = nil end
end

local function launch()
  local folder = path:gsub("/", "\\")
  local python = folder .. "..\\Tracking\\.venv\\Scripts\\pythonw.exe"
  local script = '"' .. folder .. 'track.py"'
  local status = tonumber(shell.ShellExecuteW(nil, wide("open"), wide(python), wide(script), wide(folder), 0))
  if status <= 32 then obs.script_log(obs.LOG_ERROR, "Unable to start Ember face tracking (" .. status .. ")") end
end

local function tick()
  local source = obs.obs_get_source_by_name("Ember Kettle 3D")
  if not source then release(); return end
  local showing = obs.obs_source_active(source)
  obs.obs_source_release(source)
  if not showing then release(); return end

  local now = tonumber(kernel.GetTickCount64())
  local muted = voice == nil or native.obs_source_muted(voice)
  local level = muted and 0 or tonumber(bridge.forge_voice_level())
  local request = io.open(path .. "active.txt", "w")
  if request then
    request:write(string.format("%.0f %d %.3f %d\n", now, generation, level, muted and 1 or 0))
    request:close()
  end
  if active then return end
  voice = native.obs_get_source_by_name("Voice")
  if voice ~= nil then
    meter = native.obs_volmeter_create(0)
    native.obs_volmeter_attach_source(meter, voice)
    native.obs_volmeter_add_callback(meter, bridge.forge_sample, nil)
  end
  launch()
  active = true
end

function script_load(settings) obs.timer_add(tick, 90) end
function script_unload() obs.timer_remove(tick); release() end
function script_description()
  return "Controls the Ember Kettle 3D rig. Recenter while looking forward with your shoulders relaxed."
end
function script_properties()
  local properties = obs.obs_properties_create()
  obs.obs_properties_add_button(properties, "center", "Recenter Ember", function()
    generation = generation + 1
    return false
  end)
  return properties
end
