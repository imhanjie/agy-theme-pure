// Windows system-output meter. The loader receives eight levels per frame.
using System;
using System.Runtime.InteropServices;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class DeviceEnumerator {}

// Methods follow the native vtable order. Unused slots are never called.
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDeviceEnumerator {
    void EnumAudioEndpoints();
    void GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevice {
    void Activate(ref Guid iid, int context, IntPtr parameters, out IAudioClient client);
}
[ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioClient {
    void Initialize(int mode, int flags, long duration, long period, IntPtr format, IntPtr session);
    void GetBufferSize();
    void GetStreamLatency();
    void GetCurrentPadding();
    void IsFormatSupported();
    void GetMixFormat(out IntPtr format);
    void GetDevicePeriod();
    void Start();
    void Stop();
    void Reset();
    void SetEventHandle();
    void GetService(ref Guid iid, out ICaptureClient capture);
}
[ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ICaptureClient {
    void GetBuffer(out IntPtr data, out int frames, out int flags, IntPtr devicePosition, IntPtr clockPosition);
    void ReleaseBuffer(int frames);
    void GetNextPacketSize(out int frames);
}

class Spectrum {
    const int Size = 1024;
    static readonly int[] Edges = {35, 95, 200, 420, 850, 1700, 3400, 6800, 16000};
    readonly double[] real = new double[Size], imag = new double[Size], window = new double[Size];
    readonly int rate;
    int used;
    public readonly int[] Levels = new int[8];

    public Spectrum(int sampleRate) {
        rate = sampleRate;
        for (int i = 0; i < Size; i++) window[i] = 0.5 - 0.5 * Math.Cos(2 * Math.PI * i / Size);
    }

    public void Sample(double sample) {
        real[used] = sample * window[used];
        if (++used != Size) return;
        used = 0;
        Array.Clear(imag, 0, Size);
        // Radix-2 FFT in bit-reversed input order.
        for (int i = 1, j = 0; i < Size; i++) {
            int bit = Size >> 1;
            while ((j & bit) != 0) { j ^= bit; bit >>= 1; }
            j ^= bit;
            if (i < j) { double swap = real[i]; real[i] = real[j]; real[j] = swap; }
        }
        for (int span = 2; span <= Size; span *= 2) {
            for (int offset = 0; offset < span / 2; offset++) {
                double angle = -2 * Math.PI * offset / span;
                double c = Math.Cos(angle), s = Math.Sin(angle);
                for (int i = offset; i < Size; i += span) {
                    int j = i + span / 2;
                    double re = c * real[j] - s * imag[j], im = c * imag[j] + s * real[j];
                    real[j] = real[i] - re; imag[j] = imag[i] - im;
                    real[i] += re; imag[i] += im;
                }
            }
        }
        for (int band = 0; band < Levels.Length; band++) {
            double peak = 0;
            int end = Math.Min(Size / 2, (int)Math.Ceiling(Edges[band + 1] * (double)Size / rate));
            for (int i = (int)Math.Ceiling(Edges[band] * (double)Size / rate); i < end; i++)
                peak = Math.Max(peak, real[i] * real[i] + imag[i] * imag[i]);
            double db = 10 * Math.Log10(Math.Max(4 * peak / (Size * Size), 1e-10));
            int level = (int)Math.Round(100 * Math.Min(1, Math.Max(0, (db + 64) / 58)));
            Levels[band] = Math.Max(Levels[band], level);
        }
    }
}

class AudioMeter {
    [MTAThread]
    static int Main() {
        // The anonymous stdin pipe closes even if the parent crashes.
        new Thread(() => { Console.In.Read(); Environment.Exit(0); }) { IsBackground = true }.Start();
        try { Capture(); return 0; }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }

    static void Capture() {
        IDevice device;
        ((IDeviceEnumerator)new DeviceEnumerator()).GetDefaultAudioEndpoint(0, 1, out device);
        Guid audioId = typeof(IAudioClient).GUID, captureId = typeof(ICaptureClient).GUID;
        IAudioClient audio;
        device.Activate(ref audioId, 23, IntPtr.Zero, out audio);
        IntPtr format;
        audio.GetMixFormat(out format);
        int stride, bits, encoding, rate;
        try {
            rate = Marshal.ReadInt32(format, 4);
            stride = Marshal.ReadInt16(format, 12);
            bits = Marshal.ReadInt16(format, 14);
            encoding = (ushort)Marshal.ReadInt16(format);
            if (encoding == 0xfffe) encoding = Marshal.ReadInt32(format, 24); // SubFormat.Data1
            if (!(encoding == 3 && bits == 32) && !(encoding == 1 && (bits == 16 || bits == 24 || bits == 32)))
                throw new NotSupportedException("Unsupported output device format");
            audio.Initialize(0, 0x20000, 1000000, 0, format, IntPtr.Zero);
        } finally { Marshal.FreeCoTaskMem(format); }
        ICaptureClient capture;
        audio.GetService(ref captureId, out capture);
        Spectrum spectrum = new Spectrum(rate);
        byte[] buffer = new byte[0];
        string previous = null;
        audio.Start();
        while (true) {
            Thread.Sleep(50);
            int frames;
            capture.GetNextPacketSize(out frames);
            while (frames > 0) {
                IntPtr data;
                int flags;
                capture.GetBuffer(out data, out frames, out flags, IntPtr.Zero, IntPtr.Zero);
                try {
                    bool silent = (flags & 2) != 0;
                    if (!silent) {
                        int count = checked(frames * stride);
                        if (buffer.Length < count) buffer = new byte[count];
                        Marshal.Copy(data, buffer, 0, count);
                    }
                    for (int i = 0; i < frames; i++) {
                        int offset = i * stride;
                        double sample = 0;
                        if (!silent) {
                            if (encoding == 3) sample = BitConverter.ToSingle(buffer, offset);
                            else if (bits == 16) sample = BitConverter.ToInt16(buffer, offset) / 32768.0;
                            else if (bits == 32) sample = BitConverter.ToInt32(buffer, offset) / 2147483648.0;
                            else sample = ((buffer[offset] << 8) | (buffer[offset+1] << 16) | (buffer[offset+2] << 24)) / 2147483648.0;
                        }
                        spectrum.Sample(sample);
                    }
                } finally { capture.ReleaseBuffer(frames); }
                capture.GetNextPacketSize(out frames);
            }
            string line = string.Join(" ", spectrum.Levels);
            if (line != previous) { Console.WriteLine(line); previous = line; }
            Array.Clear(spectrum.Levels, 0, spectrum.Levels.Length);
        }
    }
}
