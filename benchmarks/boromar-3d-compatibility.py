"""Report the installed Windows OpenGL driver from a short-lived offscreen context."""
import ctypes as ct
from ctypes import wintypes as wt
import json
import platform
import sys

if sys.platform != "win32":
    raise SystemExit("This probe uses Windows WGL.")

class PixelFormat(ct.Structure):
    _fields_ = [("nSize", wt.WORD), ("nVersion", wt.WORD), ("dwFlags", wt.DWORD),
                *[(name, wt.BYTE) for name in ("iPixelType", "cColorBits", "cRedBits", "cRedShift",
                  "cGreenBits", "cGreenShift", "cBlueBits", "cBlueShift", "cAlphaBits", "cAlphaShift",
                  "cAccumBits", "cAccumRedBits", "cAccumGreenBits", "cAccumBlueBits", "cAccumAlphaBits",
                  "cDepthBits", "cStencilBits", "cAuxBuffers", "iLayerType", "bReserved")],
                ("dwLayerMask", wt.DWORD), ("dwVisibleMask", wt.DWORD), ("dwDamageMask", wt.DWORD)]

def function(dll, name, result, *arguments):
    proc = getattr(dll, name)
    proc.restype, proc.argtypes = result, list(arguments)
    return proc

def checked(value):
    if not value:
        raise ct.WinError(ct.get_last_error())
    return value

def main():
    user, gdi, gl = [ct.WinDLL(name, use_last_error=True) for name in ("user32", "gdi32", "opengl32")]
    handle = wt.HANDLE
    window = function(user, "CreateWindowExW", handle, wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD,
                      ct.c_int, ct.c_int, ct.c_int, ct.c_int, handle, handle, handle, ct.c_void_p)
    hwnd = checked(window(0, "STATIC", "Boromar graphics probe", 0, 0, 0, 8, 8, None, None, None, None))
    hdc = checked(function(user, "GetDC", handle, handle)(hwnd))
    ctx = None
    current = function(gl, "wglMakeCurrent", wt.BOOL, handle, handle)
    try:
        p = PixelFormat()
        p.nSize, p.nVersion, p.dwFlags, p.cColorBits, p.cDepthBits = ct.sizeof(p), 1, 0x20 | 0x04 | 0x01, 24, 24
        choose = function(gdi, "ChoosePixelFormat", ct.c_int, handle, ct.POINTER(PixelFormat))
        set_format = function(gdi, "SetPixelFormat", wt.BOOL, handle, ct.c_int, ct.POINTER(PixelFormat))
        checked(set_format(hdc, checked(choose(hdc, ct.byref(p))), ct.byref(p)))
        ctx = checked(function(gl, "wglCreateContext", handle, handle)(hdc))
        checked(current(hdc, ctx))
        get = function(gl, "glGetString", ct.c_char_p, ct.c_uint)
        def name(which):
            data = get(which)
            return data.decode("ascii", "replace") if data else ""
        extensions = set(name(0x1F03).split())
        result = dict(scope="Offscreen Windows OpenGL driver capability. No 3D application or game benchmark.",
                      windows_version=platform.version(), vendor=name(0x1F00), renderer=name(0x1F01),
                      opengl_version=name(0x1F02), extensions={
                          e: e in extensions for e in ("GL_ARB_shader_draw_parameters","GL_ARB_clip_control")})
        print(json.dumps(result, indent=2))
    finally:
        if ctx:
            current(None, None)
            function(gl, "wglDeleteContext", wt.BOOL, handle)(ctx)
        function(user, "ReleaseDC", ct.c_int, handle, handle)(hwnd, hdc)
        function(user, "DestroyWindow", wt.BOOL, handle)(hwnd)

if __name__ == "__main__":
    main()

