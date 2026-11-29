#include <windows.h>
#include <stdbool.h>

/* OBS calls this function on its audio thread. Only atomic Windows calls run here. */
static volatile LONG last_voice;
static volatile LONG last_level;
__declspec(dllexport) void forge_sample(void *unused, const float *magnitude,
                                        const float *peak, const float *input_peak)
{
    (void)unused; (void)magnitude; (void)input_peak;
    float loudest = peak[0] > peak[1] ? peak[0] : peak[1];
    if (loudest > -48.0f)
        InterlockedExchange(&last_level, (LONG)((loudest + 48.0f) * 100));
    else
        InterlockedExchange(&last_level, 0);
    if (loudest > -38.0f)
        InterlockedExchange(&last_voice, (LONG)GetTickCount());
}

__declspec(dllexport) double forge_voice_level(void)
{
    LONG level = InterlockedCompareExchange(&last_level, 0, 0);
    return level < 3000 ? (double)level / 3000.0 : 1.0;
}

__declspec(dllexport) int forge_speaking(void)
{
    DWORD last = (DWORD)InterlockedCompareExchange(&last_voice, 0, 0);
    return last != 0 && (DWORD)(GetTickCount() - last) < 160;
}
