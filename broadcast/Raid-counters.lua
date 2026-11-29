obs = obslua
local keys = {}
local definitions = {
  {"boss_plus", "Add a boss kill", "Boss total", 1, "OBS_KEY_7"},
  {"wipe_plus", "Add a wipe", "Wipe total", 1, "OBS_KEY_8"},
  {"boss_minus", "Undo a boss kill", "Boss total", -1, "OBS_KEY_7", true},
  {"wipe_minus", "Undo a wipe", "Wipe total", -1, "OBS_KEY_8", true}
}
local started_replay = false
local function banner(visible)
  for _,name in ipairs({"Forge live", "Raid desk", "Raid desk + camera"}) do
    local source = obs.obs_get_source_by_name(name)
    if source then
      local item = obs.obs_scene_find_source(obs.obs_scene_from_source(source), "Boss defeated")
      if item then obs.obs_sceneitem_set_visible(item, visible) end
      obs.obs_source_release(source)
    end
  end
end
local function hide_banner()
  obs.timer_remove(hide_banner)
  banner(false)
end
local function change(name, delta)
  local source = obs.obs_get_source_by_name(name)
  if not source then return end
  local data = obs.obs_source_get_settings(source)
  local value = tonumber(obs.obs_data_get_string(data, "text")) or 0
  value = delta and math.max(0, value + delta) or 0
  obs.obs_data_set_string(data, "text", string.format("%02d", value))
  obs.obs_source_update(source, data)
  obs.obs_data_release(data)
  obs.obs_source_release(source)
  if name == "Boss total" and delta == 1 then
    banner(true)
    obs.timer_remove(hide_banner)
    obs.timer_add(hide_banner,3200)
  end
end
local function stream_event(event)
  if event == obs.OBS_FRONTEND_EVENT_STREAMING_STARTED and not obs.obs_frontend_replay_buffer_active() then
    obs.obs_frontend_replay_buffer_start()
    started_replay = true
  elseif event == obs.OBS_FRONTEND_EVENT_STREAMING_STOPPED and started_replay then
    obs.obs_frontend_replay_buffer_stop()
    started_replay = false
  end
end
function script_description()
  return "Update the boss and wipe totals on the raid desk. Ctrl+Alt+7 or 8 adds one. Hold Shift too to undo one."
end
function script_properties()
  local props = obs.obs_properties_create()
  obs.obs_properties_add_button(props, "reset", "Reset both totals", function()
    change("Boss total", nil)
    change("Wipe total", nil)
    return true
  end)
  return props
end
function script_load(settings)
  for _, item in ipairs(definitions) do
    local callback = function(pressed) if pressed then change(item[3],item[4]) end end
    local id = obs.obs_hotkey_register_frontend("forge_" .. item[1], item[2], callback)
    local data = obs.obs_data_get_array(settings, item[1]) or obs.obs_data_array_create()
    if not obs.obs_data_has_user_value(settings,item[1]) then
      local bind = obs.obs_data_create()
      obs.obs_data_set_bool(bind, "control", true)
      obs.obs_data_set_bool(bind, "alt", true)
      obs.obs_data_set_bool(bind, "shift", item[6] or false)
      obs.obs_data_set_string(bind, "key", item[5])
      obs.obs_data_array_push_back(data, bind)
      obs.obs_data_release(bind)
    end
    obs.obs_hotkey_load(id,data)
    obs.obs_data_array_release(data)
    keys[item[1]] = {id, callback}
  end
  obs.obs_frontend_add_event_callback(stream_event)
end
function script_save(settings)
  for name, key in pairs(keys) do
    local data = obs.obs_hotkey_save(key[1])
    obs.obs_data_set_array(settings, name, data)
    obs.obs_data_array_release(data)
  end
end
