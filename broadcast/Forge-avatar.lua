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
int forge_speaking(void);
uint64_t GetTickCount64(void);
int MultiByteToWideChar(unsigned int, unsigned long, const char *, int, wchar_t *, int);
intptr_t ShellExecuteW(void *, const wchar_t *, const wchar_t *, const wchar_t *, const wchar_t *, int);
]]
local native = ffi.load("obs")
local bridge = ffi.load(script_path().."voice-meter.dll")
local kernel = ffi.load("kernel32")
local shell = ffi.load("shell32")
local tracking = script_path() .. "../Tracking/"
local meter, voice
local mouth_state = 0
local left_closed, right_closed = false, false
local left_hold, right_hold = 0, 0
local tracking_active = false
local calibration = 0
local last_heartbeat = 0
local x, y, roll, width, scale = 0, 0, 0, 1, 1

local function wide(text)
  local result = ffi.new("wchar_t[?]", #text + 1)
  kernel.MultiByteToWideChar(65001, 0, text, -1, result, #text + 1)
  return result
end

local function stop_tracking()
  if tracking_active then os.remove(tracking .. "active.txt") end
  tracking_active = false
  last_heartbeat = 0
  x, y, roll, width, scale = 0, 0, 0, 1, 1
end

local function update_pose(items)
  local now = tonumber(kernel.GetTickCount64())
  if not tracking_active or now - last_heartbeat >= 300 then
    local request = io.open(tracking .. "active.txt", "w")
    if request then
      request:write(string.format("%.0f %d\n", now, calibration))
      request:close()
      last_heartbeat = now
    end
  end
  if not tracking_active then
    local folder = tracking:gsub("/", "\\")
    shell.ShellExecuteW(nil, wide("open"), wide(folder .. ".venv\\Scripts\\pythonw.exe"),
      wide('"' .. folder .. 'track-head.py"'), wide(folder), 0)
    tracking_active = true
  end

  local pose = io.open(tracking .. "pose.txt", "r")
  local timestamp, dx, dy, angle, shrink, zoom, jaw, left_blink, right_blink
  if pose then
    timestamp, dx, dy, angle, shrink, zoom, jaw, left_blink, right_blink =
      pose:read("*n", "*n", "*n", "*n", "*n", "*n", "*n", "*n", "*n")
    pose:close()
  end
  if not right_blink or timestamp > now or now - timestamp > 450 then
    dx, dy, angle, shrink, zoom = 0, 0, 0, 1, 1
    jaw, left_blink, right_blink = nil, 0, 0
  end
  local function ease(current, target, low, high)
    return current + (math.max(low, math.min(high, target)) - current) * 0.35
  end
  x = ease(x, dx, -25, 25)
  y = ease(y, dy, -19, 19)
  roll = ease(roll, angle, -20, 20)
  width = ease(width, shrink, 0.80, 1)
  scale = ease(scale, zoom, 0.86, 1.06)

  local bounds = obs.vec2()
  bounds.x, bounds.y = 218 * scale * width, 256 * scale
  local position = obs.vec2()
  position.x, position.y = 1151 + x, 198 + y
  for _, item in ipairs(items) do
    obs.obs_sceneitem_set_alignment(item, 0)
    obs.obs_sceneitem_set_bounds_type(item, obs.OBS_BOUNDS_STRETCH)
    obs.obs_sceneitem_set_bounds(item, bounds)
    obs.obs_sceneitem_set_pos(item, position)
    obs.obs_sceneitem_set_rot(item, roll)
  end
  return jaw, left_blink, right_blink
end

local function show(item, visible)
  if obs.obs_sceneitem_visible(item) ~= visible then
    obs.obs_sceneitem_set_visible(item, visible)
  end
end

local function update_expressions(mouth_soft, mouth_open, eye_left, eye_right, jaw, left_blink, right_blink)
  if voice == nil or native.obs_source_muted(voice) then
    mouth_state = 0
  else
    local speaking = bridge.forge_speaking() ~= 0
    if jaw == nil then
      mouth_state = speaking and 2 or 0
    elseif jaw >= (mouth_state == 2 and 0.23 or 0.34) then
      mouth_state = 2
    elseif speaking or jaw >= (mouth_state > 0 and 0.09 or 0.15) then
      mouth_state = 1
    else
      mouth_state = 0
    end
  end
  local now = tonumber(kernel.GetTickCount64())
  if left_blink >= (left_closed and 0.30 or 0.50) then left_hold = now + 90 end
  if right_blink >= (right_closed and 0.30 or 0.50) then right_hold = now + 90 end
  left_closed, right_closed = now < left_hold, now < right_hold
  show(mouth_soft, mouth_state == 1)
  show(mouth_open, mouth_state == 2)
  show(eye_left, left_closed)
  show(eye_right, right_closed)
end
local function release_meter()
  if meter ~= nil then
    native.obs_volmeter_remove_callback(meter, bridge.forge_sample, nil)
    native.obs_volmeter_destroy(meter)
    meter = nil
  end
  if voice ~= nil then native.obs_source_release(voice); voice = nil end
  mouth_state = 0
  left_closed, right_closed = false, false
  left_hold, right_hold = 0, 0
end
local function tick()
  local source = obs.obs_get_source_by_name("Forge live")
  if not source then release_meter(); stop_tracking(); return end
  if not obs.obs_source_active(source) then
    release_meter()
    stop_tracking()
    obs.obs_source_release(source)
    return
  end
  if meter == nil then
    voice = native.obs_get_source_by_name("Voice")
    if voice ~= nil then
      meter = native.obs_volmeter_create(0)
      native.obs_volmeter_attach_source(meter,voice)
      native.obs_volmeter_add_callback(meter,bridge.forge_sample,nil)
    end
  end
  local scene = obs.obs_scene_from_source(source)
  local idle = obs.obs_scene_find_source(scene,"Ember resting")
  local soft = obs.obs_scene_find_source(scene,"Ember mouth soft")
  local open = obs.obs_scene_find_source(scene,"Ember mouth open")
  local left = obs.obs_scene_find_source(scene,"Ember left eyelid")
  local right = obs.obs_scene_find_source(scene,"Ember right eyelid")
  if idle and soft and open and left and right then
    local jaw, left_blink, right_blink = update_pose({idle, soft, open, left, right})
    update_expressions(soft, open, left, right, jaw, left_blink, right_blink)
  end
  obs.obs_source_release(source)
end
function script_load(settings) obs.timer_add(tick,40) end
function script_unload() obs.timer_remove(tick); stop_tracking(); release_meter() end
function script_description() return "Ember follows your webcam movement and reacts to the Voice input." end
function script_properties()
  local properties = obs.obs_properties_create()
  obs.obs_properties_add_button(properties, "center", "Recenter Ember", function()
    calibration = calibration + 1
    return false
  end)
  return properties
end
