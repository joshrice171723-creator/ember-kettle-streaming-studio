obs = obslua
local ffi = require('ffi')
ffi.cdef[[uint64_t GetTickCount64(void); unsigned long GetCurrentProcessId(void);]]
ffi.cdef[[void *obs_get_video(void); uint64_t video_output_get_skipped_frames(void *video);]]
local clock = ffi.load('kernel32')
local native = ffi.load('obs')
local started, recording, phase = 0, 0, 0
local directory, scene, previous_scene
local production, before_skipped = false, 0
local audio_sources = {}
local scene_name, media_name, avatar_name = 'Ember qualification', 'Sync reference', 'Ember avatar'
local before_frames, before_lagged, rows = 0, 0, {}

local function now() return tonumber(clock.GetTickCount64()) end
local function write(name, value)
    local file = assert(io.open(directory .. '/' .. name, 'w'))
    file:write(value)
    file:close()
end

local function add_source(kind, name, settings)
    local source = obs.obs_source_create(kind, name, settings, nil)
    assert(source, 'Could not create ' .. name)
    local item = obs.obs_scene_add(scene, source)
    obs.obs_source_release(source)
    return source, item
end

local function restore()
    for _, entry in ipairs(audio_sources) do
        obs.obs_source_set_muted(entry.source, entry.muted)
        obs.obs_source_release(entry.source)
    end
    audio_sources = {}
    if previous_scene then
        obs.obs_frontend_set_current_scene(previous_scene)
        obs.obs_source_release(previous_scene)
        previous_scene = nil
    end
    if scene and production then
        obs.obs_source_remove(obs.obs_scene_get_source(scene))
        obs.obs_scene_release(scene)
        scene = nil
        obs.obs_frontend_save()
    end
end

local function finish()
    local lines = {'elapsed_ms,total_frames,lagged_frames,average_render_ms,encoded_frames,skipped_encode_frames'}
    for _, row in ipairs(rows) do table.insert(lines, row) end
    write('obs-frame-stats.csv', table.concat(lines, '\n') .. '\n')
    write('obs-complete.txt', obs.obs_frontend_get_last_recording())
    obs.timer_remove(tick)
    phase = 4
    restore()
    -- The owning runner closes its portable window after this completion marker.
end

local function step()
    local time = now()
    if obs.obs_frontend_streaming_active() then
        write('obs-failed.txt', 'Unexpected streaming state. Measurement stopped.')
        obs.timer_remove(tick)
        restore()
        return
    end
    if phase == 0 and time - started > 8000 then
        if obs.obs_frontend_recording_active() then
            write('obs-failed.txt', 'Another recording started before the test.')
            obs.timer_remove(tick)
            restore()
            return
        end
        before_frames, before_lagged = obs.obs_get_total_frames(), obs.obs_get_lagged_frames()
        before_skipped = tonumber(native.video_output_get_skipped_frames(native.obs_get_video()))
        obs.obs_frontend_recording_start()
        phase = 1
    elseif phase == 1 and obs.obs_frontend_recording_active() then
        local media = obs.obs_get_source_by_name(media_name)
        obs.obs_source_media_restart(media)
        obs.obs_source_release(media)
        recording, phase = time, 2
    elseif phase == 2 then
        local output = obs.obs_frontend_get_recording_output()
        local frames, skipped = 0, 0
        if output then
            frames = obs.obs_output_get_total_frames(output)
            skipped = tonumber(native.video_output_get_skipped_frames(native.obs_get_video())) - before_skipped
            obs.obs_output_release(output)
        end
        table.insert(rows, table.concat({time - recording, obs.obs_get_total_frames() - before_frames,
            obs.obs_get_lagged_frames() - before_lagged, obs.obs_get_average_frame_time_ns() / 1000000,
            frames, skipped}, ','))
        if time - recording > 30000 then
            obs.obs_frontend_recording_stop()
            phase = 3
        end
    elseif phase == 3 and not obs.obs_frontend_recording_active() then
        finish()
    elseif time - started > 60000 and phase < 2 then
        write('obs-failed.txt', 'Recording did not start within 60 seconds.')
        obs.timer_remove(tick)
        restore()
        -- The owning runner handles a failed portable instance.
    end
end

function tick()
    local ok, failure = xpcall(step, debug.traceback)
    if not ok then
        write('obs-failed.txt', failure)
        obs.timer_remove(tick)
        if phase == 2 and obs.obs_frontend_recording_active() then obs.obs_frontend_recording_stop() end
        restore()
    end
end

local function load(settings)
    directory = obs.obs_data_get_string(settings, 'directory')
    local url = obs.obs_data_get_string(settings, 'avatar_url')
    if directory == '' then
        directory = script_path():gsub('/$', '')
        production = true
        local arm = io.open(directory .. '/allow-local-recording.once', 'r')
        if not arm then return end
        local expected = tonumber(arm:read('*a'))
        arm:close()
        if expected ~= tonumber(clock.GetCurrentProcessId()) then return end
        os.remove(directory .. '/allow-local-recording.once')
        if obs.obs_frontend_recording_active() or obs.obs_frontend_streaming_active() then
            write('obs-failed.txt', 'OBS must be offline before qualification.')
            return
        end
        previous_scene = obs.obs_frontend_get_current_scene()
        scene_name, media_name, avatar_name = '__Ember Qualification TEMP', '__Ember Qualification Sync', '__Ember Qualification Avatar'
        local existing = obs.obs_get_source_by_name(scene_name)
        if existing then
            obs.obs_source_release(existing)
            write('obs-failed.txt', 'The temporary scene name is already in use.')
            restore()
            return
        end
        url = 'http://127.0.0.1:17868/?output'
        -- Preserve global audio state while the file provides the test sound.
        for channel = 1, 5 do
            local source = obs.obs_get_output_source(channel)
            if source then
                table.insert(audio_sources, {source = source, muted = obs.obs_source_muted(source)})
                obs.obs_source_set_muted(source, true)
            end
        end
    end
    started = now()
    scene = obs.obs_scene_create(scene_name)
    local media_settings = obs.obs_data_create()
    obs.obs_data_set_string(media_settings, 'local_file', directory .. '/sync-reference.mp4')
    obs.obs_data_set_bool(media_settings, 'is_local_file', true)
    obs.obs_data_set_bool(media_settings, 'looping', true)
    obs.obs_data_set_bool(media_settings, 'restart_on_activate', true)
    add_source('ffmpeg_source', media_name, media_settings)
    obs.obs_data_release(media_settings)
    if url ~= '' then
        local browser_settings = obs.obs_data_create()
        obs.obs_data_set_string(browser_settings, 'url', url)
        local browser_width = obs.obs_data_get_int(settings, 'browser_width')
        local browser_height = obs.obs_data_get_int(settings, 'browser_height')
        local browser_scale = obs.obs_data_get_double(settings, 'browser_scale')
        if browser_width == 0 then browser_width = 640 end
        if browser_height == 0 then browser_height = 720 end
        if browser_scale == 0 then browser_scale = 1 end
        obs.obs_data_set_int(browser_settings, 'width', browser_width)
        obs.obs_data_set_int(browser_settings, 'height', browser_height)
        obs.obs_data_set_int(browser_settings, 'fps', 60)
        obs.obs_data_set_bool(browser_settings, 'fps_custom', true)
        local source, item = add_source('browser_source', avatar_name, browser_settings)
        local position = obs.vec2()
        position.x, position.y = 1280 - browser_width * browser_scale, 720 - browser_height * browser_scale
        obs.obs_sceneitem_set_pos(item, position)
        local scale = obs.vec2()
        scale.x, scale.y = browser_scale, browser_scale
        obs.obs_sceneitem_set_scale(item, scale)
        obs.obs_data_release(browser_settings)
    end
    obs.obs_frontend_set_current_scene(obs.obs_scene_get_source(scene))
    obs.timer_add(tick, 100)
end

function script_load(settings)
    local ok, failure = xpcall(function() load(settings) end, debug.traceback)
    if not ok then
        if directory and directory ~= '' then write('obs-failed.txt', failure) end
        restore()
    end
end

function script_unload()
    obs.timer_remove(tick)
    if (phase == 1 or phase == 2) and obs.obs_frontend_recording_active() then obs.obs_frontend_recording_stop() end
    restore()
    if scene then obs.obs_scene_release(scene) end
end
