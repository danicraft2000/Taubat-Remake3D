// Perfis de qualidade. "auto" escolhe pelo hardware informado pelo navegador (8 GB -> média).
export const PRESETS = {
  baixa: { pixelRatio: 1, shadowMap: 1024, shadowRange: 140, bloom: false, antialias: false,
    buildingDist: 1300, treeDist: 500, propDist: 260, nearGroundDist: 700, groundTexPx: 512, regionLoad: 1800,
    landmarkDetail: 450, fog: 0.00022 },
  media: { pixelRatio: 1.5, shadowMap: 2048, shadowRange: 200, bloom: true, antialias: true,
    buildingDist: 2000, treeDist: 800, propDist: 380, nearGroundDist: 900, groundTexPx: 1024, regionLoad: 2600,
    landmarkDetail: 700, fog: 0.00016 },
  alta: { pixelRatio: 2, shadowMap: 4096, shadowRange: 260, bloom: true, antialias: true,
    buildingDist: 3000, treeDist: 1300, propDist: 550, nearGroundDist: 1200, groundTexPx: 1024, regionLoad: 3400,
    landmarkDetail: 1100, fog: 0.00011 },
};

export function autoPreset() {
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 4;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mobile || mem <= 4 || cores <= 2) return 'baixa';
  if (mem <= 8) return 'media';
  return 'alta';
}

export function resolveQuality(name) {
  const key = name === 'auto' || !PRESETS[name] ? autoPreset() : name;
  return { name: key, ...PRESETS[key] };
}
