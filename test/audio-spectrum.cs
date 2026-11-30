using System;
using System.Linq;

class CheckSpectrum {
    static int Main() {
        const int rate = 48000;
        int[] tones = {47, 140, 281, 562, 1125, 2250, 4500, 9000};
        for (int band = 0; band < tones.Length; band++) {
            Spectrum spectrum = new Spectrum(rate);
            for (int i = 0; i < 1024; i++)
                spectrum.Sample(0.1 * Math.Sin(2 * Math.PI * tones[band] * i / rate));
            int peak = Array.IndexOf(spectrum.Levels, spectrum.Levels.Max());
            if (spectrum.Levels[peak] == 0 || peak != band) return 1;
            Array.Clear(spectrum.Levels, 0, spectrum.Levels.Length);
            for (int i = 0; i < 1024; i++) spectrum.Sample(0);
            if (spectrum.Levels.Max() != 0) return 1;
        }
        return 0;
    }
}
