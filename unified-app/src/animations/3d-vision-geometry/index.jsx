import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  CAMERA, TOY, buildGeometryLab, depthErrorPerPixel, minSearchableDepth,
  quantizedDepthInterval, stereoPair, volumeRender,
} from './geometryModel.js';

const fmt = (v, d = 2) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));

export default function Vision3dGeometry() {
  const [baseline, setBaseline] = useState(TOY.baseline);
  const [depth, setDepth] = useState(TOY.hero[2]);
  const [step, setStep] = useState(1);
  const [densityScale, setDensityScale] = useState(1);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildGeometryLab, []);

  const hero = [TOY.hero[0], TOY.hero[1], depth];
  const pair = stereoPair(hero, baseline);
  const quant = quantizedDepthInterval(depth, baseline, step);
  const errorPerPixel = depthErrorPerPixel(depth, baseline);
  const minDepth = minSearchableDepth(baseline);
  const nerf = useMemo(
    () => volumeRender(undefined, { densityScale }),
    [densityScale],
  );
  const noiseCell = (d, b) => lab.noise.flat()
    .find((r) => r.depth === d && r.baseline === b);

  // Top-down (X-Z) plate. X in [-2.2, 2.2] m, Z in [0, 14] m.
  const W = 800; const H = 340;
  const px = (x) => 70 + ((x + 2.2) / 4.4) * (W - 140);
  const pz = (z) => H - 46 - (Math.min(z, 14) / 14) * (H - 96);
  const estimate = quant.estimate === null ? null : {
    x: ((pair.left.u - CAMERA.cx) / CAMERA.focal) * quant.estimate,
    z: quant.estimate,
  };
  const rayPoint = (z) => ({
    x: ((pair.left.u - CAMERA.cx) / CAMERA.focal) * z,
    z,
  });

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="3D vision geometry"
        title="One image is a ray of answers; depth is bought with baseline"
        note={`Exact planted toy, honestly disclosed: a pinhole camera (focal length ${CAMERA.focal} px, principal point ${CAMERA.cx}, ${CAMERA.cy}, ${CAMERA.width}x${CAMERA.height} image) and a seeded scene of 48 points with known ground truth (seed ${TOY.seed}), so every number below is computed, not asserted. Conventions: camera coordinates X right, Y down, Z forward in metres; the left camera is at the origin, the right at (baseline, 0, 0) with the same orientation (a rectified pair), so disparity d = u_left - u_right = f * baseline / Z and depth Z = f * baseline / d. The NeRF ray is exact alpha compositing over planted densities, not a trained field. The Gaussian splat pixel is a disclosed stand-in -- isotropic planted Gaussians with an approximate projected radius, composited front-to-back -- not a trained splat scene and not a real rasterizer (no covariance Jacobian, no spherical harmonics, no tile sorting). Neighbours: Conv2D (what a network does with the image once geometry has flattened it), CLIP (image-text embeddings with no depth at all), multimodal LLM (vision tokens entering a language model).`}
      >
        <Steps items={[
          { title: 'A pixel is a ray, not a point', body: 'Pinhole projection divides by depth: u = cx + f X/Z, v = cy + f Y/Z. Every point on the ray through that pixel -- the planted hero at 6 m, the same direction at 3, 12 or 24 m -- lands on the identical pixel. A single image therefore fixes direction exactly and depth not at all; monocular depth models break the tie with learned priors about object sizes and scenes, which is why their metric scale fails on unfamiliar scenes while relative ordering often survives. Geometry alone cannot do it, and no architecture changes that.', pass: true },
          { title: 'A second camera buys depth, at a quadratic price', body: 'Translate the camera by a baseline B and the same point shifts by disparity d = fB/Z pixels. Inverting gives depth, but the error per pixel of disparity error is Z^2/(fB): double the depth and the same one-pixel mistake costs four times as many metres. Baseline and focal length buy precision linearly; depth taxes it quadratically. That one derivative explains most stereo rig design, and why far-field depth from a phone-sized baseline is mostly prior, not measurement.', pass: true },
          { title: 'Matching is a 1D search along the epipolar line', body: 'The corresponding point in the second image cannot be anywhere: every depth along the left ray projects onto a single line in the right image, the epipolar line through the epipole. Rectification rotates both cameras so that line becomes the image row, and correspondence becomes a search over disparity alone. Depth then chooses the position along the line. Anything off the line is geometrically impossible, whatever it looks like -- a constraint learned matchers still benefit from being given.', pass: true },
          { title: 'NeRF and splats composite the same way, represent differently', body: 'Volume rendering walks a ray, turns density into alpha = 1 - exp(-sigma * delta) per sample, and accumulates colour with weights w = T * alpha where transmittance T is the product of (1 - alpha) over everything in front. Gaussian splatting keeps the identical front-to-back compositing but replaces the density field queried along rays with explicit 3D Gaussian primitives projected and rasterised. The rendering equation is shared; where the scene lives -- a function versus a bag of primitives -- is the real difference, with opposite costs for editing, memory and speed.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Top-down view: left camera at origin, right camera ${fmt(baseline)} metres away, hero point at depth ${fmt(depth, 1)} metres with disparity ${pair.disparity === null ? 'undefined' : `${fmt(pair.disparity, 1)} pixels`}, triangulated depth ${fmt(quant.estimate)} metres`}>
          <text x="40" y="26" fontSize="12.5" fill="#334155">
            {`Top-down X-Z plane (metres) · gold = hero point, rose = triangulated estimate from ${step} px disparity steps, dots = planted scene`}
          </text>
          {lab.scene.slice(1).map((point, i) => (
            <circle key={i} cx={px(point[0])} cy={pz(point[2])} r="2.4" fill="#94a3b8" opacity="0.65" />
          ))}
          <line x1={px(0)} y1={pz(0)} x2={px(-2.2)} y2={pz(13.75)} stroke="#cbd5e1" />
          <line x1={px(0)} y1={pz(0)} x2={px(2.2)} y2={pz(13.75)} stroke="#cbd5e1" />
          <line x1={px(0)} y1={pz(0)} x2={px(hero[0])} y2={pz(hero[2])} stroke="#d97706" strokeWidth="1.6" />
          <line x1={px(baseline)} y1={pz(0)} x2={px(hero[0])} y2={pz(hero[2])} stroke="#7c3aed" strokeWidth="1.6" />
          {quant.near !== null && quant.far !== null && (
            <line
              x1={px(rayPoint(quant.near).x)} y1={pz(quant.near)}
              x2={px(rayPoint(quant.far).x)} y2={pz(quant.far)}
              stroke="#e11d48" strokeWidth="5" opacity="0.35"
            />
          )}
          <circle cx={px(0)} cy={pz(0)} r="5" fill="#0f172a" />
          <circle cx={px(baseline)} cy={pz(0)} r="5" fill="#7c3aed" />
          <circle cx={px(hero[0])} cy={pz(hero[2])} r="6" fill="#d97706" />
          {estimate && estimate.z <= 14 && (
            <circle cx={px(estimate.x)} cy={pz(estimate.z)} r="5" fill="none" stroke="#e11d48" strokeWidth="2.4" />
          )}
          <text x={px(0) - 8} y={pz(0) + 22} fontSize="11.5" fill="#334155">left camera</text>
          <text x={px(baseline) + 8} y={pz(0) + 22} fontSize="11.5" fill="#7c3aed">
            {`right camera, B = ${fmt(baseline)} m`}
          </text>
          <text x={px(hero[0]) + 12} y={pz(hero[2]) + 4} fontSize="11.5" fill="#92400e">
            {`hero (${fmt(hero[0], 1)}, ${fmt(hero[1], 1)}, ${fmt(depth, 1)}) m`}
          </text>
          <text x="40" y={H - 10} fontSize="12.5" fill="#334155">
            {baseline === 0
              ? 'Baseline zero: both cameras coincide, disparity is 0 at every depth, and triangulated depth is undefined -- not large, undefined.'
              : `Disparity ${fmt(pair.disparity, 1)} px, measured in ${step} px steps as ${fmt(quant.measured, 2)} px, triangulated depth ${fmt(quant.estimate)} m against true ${fmt(depth, 1)} m; the rose segment is the exact depth interval one step allows.`}
          </text>
        </svg>

        <ControlBench label="Stereo bench">
          <Slider label="Baseline B" value={baseline} min={0} max={0.5} step={0.01}
            onChange={setBaseline} format={(v) => `${v.toFixed(2)} m`}
            help="Zero is reachable on purpose: watch depth become undefined." />
          <Slider label="Hero depth Z" value={depth} min={1.5} max={24} step={0.5}
            onChange={setDepth} format={(v) => `${v.toFixed(1)} m`}
            help="Error per pixel grows with Z squared." />
          <label className="flex flex-col gap-1 text-sm">
            Disparity step
            <select value={step} onChange={(e) => setStep(Number(e.target.value))}>
              <option value={1}>1 px (integer matching)</option>
              <option value={0.25}>0.25 px (subpixel refinement)</option>
            </select>
          </label>
          <Slider label="NeRF density scale" value={densityScale} min={0} max={3} step={0.1}
            onChange={setDensityScale} format={(v) => `${v.toFixed(1)}x`}
            help="Zero empties the ray: background colour, no surface depth." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'Pinhole projection and the monocular ray',
            value: `hero (0.6, -0.3, 6) m projects to pixel (${fmt(lab.pair.left.u, 0)}, ${fmt(lab.pair.left.v, 0)}); scaled copies at depths ${lab.ambiguity.map((r) => fmt(r.depth, 0)).join(', ')} m project to the identical pixel, shift exactly 0 px`,
            detail: 'u = 320 + 800 * 0.6/6 = 400 and v = 240 + 800 * (-0.3)/6 = 200. Halving or quadrupling the whole point changes nothing in the image, because projection only sees X/Z and Y/Z. That is the scale ambiguity every monocular depth model must paper over with priors: relative depth can be learned, metric depth from one uncalibrated image cannot be derived. A point behind the camera (Z < 0) has no image at all; the bare formula would mirror it into the frame, so the model returns invalid instead of a plausible pixel.',
          },
          {
            label: 'Stereo error is quadratic in depth',
            value: lab.errorByDepth.map((r) => `Z ${fmt(r.depth, 1)} m: d ${fmt(r.disparity, 1)} px, ${fmt(r.errorPerPixel, 3)} m/px`).join(' · '),
            detail: `At the shipped baseline B = ${TOY.baseline} m, one pixel of disparity error costs 0.094 m at 3 m depth, 0.375 m at 6 m, 1.50 m at 12 m and 6.00 m at 24 m -- four times per doubling, exactly Z^2/(fB). Seeded measurement noise (sigma ${TOY.disparityNoise} px, 400 paired replicates) confirms it: triangulation RMSE ${fmt(noiseCell(3, 0.12).rmse, 3)} m at 3 m, ${fmt(noiseCell(6, 0.12).rmse, 3)} m at 6 m, ${fmt(noiseCell(12, 0.12).rmse, 3)} m at 12 m, against first-order predictions ${fmt(noiseCell(3, 0.12).predictedSigma, 3)}, ${fmt(noiseCell(6, 0.12).predictedSigma, 3)} and ${fmt(noiseCell(12, 0.12).predictedSigma, 3)} m. The far, narrow-baseline cell also reads deep on average (bias +${fmt(noiseCell(12, 0.06).bias, 3)} m at 12 m, B = 0.06 m) because 1/d is convex: symmetric disparity noise makes asymmetric depth noise.`,
          },
          {
            label: 'Baseline and quantization: precision has two prices',
            value: `current bench: B ${fmt(baseline)} m, Z ${fmt(depth, 1)} m, disparity ${fmt(pair.disparity, 1)} px, error ${errorPerPixel === null ? 'undefined' : `${fmt(errorPerPixel, 3)} m/px`}, ${step} px step allows depth [${fmt(quant.near)}, ${quant.far === null ? 'unbounded' : fmt(quant.far)}] m, nearest searchable depth ${minDepth === null ? 'undefined' : `${fmt(minDepth)} m`}`,
            detail: `Widening B to 0.50 m cuts the 6 m error to 0.090 m/px, but disparity there becomes 66.7 px -- beyond the ${TOY.maxDisparity} px correspondence search range, whose nearest returnable depth rises to 6.25 m: the most precise rig cannot see the hero at all, and wide baselines occlude more besides. Quantization bites from the other end: integer disparity at 24 m allows [21.33, 27.43] m, asymmetric because the far side stretches; at 40 m disparity 2.4 px rounds to 2 px and depth reads 48 m; at 200 m it rounds to 0 and depth is unbounded. Subpixel steps quarter the interval, which is why refinement matters more than another matching cost. Drag B to 0: disparity is 0 at every depth and depth is undefined, the honest answer the bench shows instead of a capped number.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Epipolar constraint: matching is 1D',
            value: `unrectified pair (right camera yawed ${lab.epipolar.yawDeg} degrees): depths ${lab.epipolar.alongRay.map((r) => fmt(r.depth, 0)).join(', ')} m along the left ray land at right-image u ${lab.epipolar.alongRay.map((r) => fmt(r.u, 1)).join(', ')} px, each within 1e-9 px of one epipolar line; a point 0.3 m off the ray misses it by ${fmt(lab.epipolar.offRay.residual, 1)} px`,
            detail: 'Depth slides the match along the line toward the vanishing point (u approaching about 330 px here, the point at infinity, where disparity dies); it never leaves the line. Rectification is the change of coordinates that makes that line the image row, which is why the rectified pair above shares v exactly. The epipole itself -- the left camera centre imaged in the right camera -- sits behind the right camera here, at u about 9464 px in homogeneous terms; the line is still exact. Search along the line, reject off it: that is most of classical stereo, and the constraint is free information learned matchers should not have to rediscover.',
          },
          {
            label: 'NeRF ray: transmittance is occlusion, computed',
            value: `planted samples at t 2-6 m, density scale ${fmt(densityScale, 1)}x: weights ${nerf.rows.map((r) => fmt(r.weight, 3)).join(', ')}, final transmittance ${fmt(nerf.finalTransmittance, 3)}, pixel RGB (${nerf.colour.map((c) => fmt(c, 3)).join(', ')}), expected depth ${nerf.expectedDepth === null ? 'undefined (empty ray)' : `${fmt(nerf.expectedDepth)} m`}`,
            detail: `At shipped density the front slab (sigma 1.2, alpha ${fmt(lab.nerf.rows[1].alpha, 3)}) takes weight ${fmt(lab.nerf.rows[1].weight, 3)} and leaves transmittance ${fmt(lab.nerf.rows[2].transmittance, 3)}, so the blue slab behind it contributes only ${fmt(lab.nerf.rows[2].weight, 3)} and the dense green slab ${fmt(lab.nerf.rows[3].weight, 3)}; expected depth ${fmt(lab.nerf.expectedDepth)} m is a weight average, not a surface. Make the front slab opaque and everything behind contributes exactly nothing, whatever its colour -- occlusion is the transmittance product, not a z-buffer rule. Scale density to zero on the bench and the pixel is pure background with expected depth undefined: an empty ray has no surface to report, and returning the mean sample depth would be a fabricated number. A trained NeRF learns sigma and colour as a function of position and view direction; the compositing arithmetic it is trained through is exactly this.`,
          },
          {
            label: 'Gaussian splatting: same compositing, explicit scene (stand-in)',
            value: `two planted Gaussians both project to sigma ${fmt(lab.splat.rows[0].sigmaPx, 0)} px (f * s / Z: 800 * 0.15/3 and 800 * 0.3/6); alphas ${lab.splat.rows.map((r) => fmt(r.alpha, 3)).join(', ')}, weights ${lab.splat.rows.map((r) => fmt(r.weight, 3)).join(', ')}, final transmittance ${fmt(lab.splat.finalTransmittance, 3)}`,
            detail: 'Disclosed stand-in: isotropic primitives, approximate projected radius, no training, no real rasterizer. What it shows exactly is the shared equation -- front-to-back alpha compositing with the same transmittance product as the NeRF ray, weights plus final transmittance summing to 1. The real method projects each anisotropic covariance through the camera Jacobian, colours from spherical harmonics, sorts by depth and rasterises in tiles, which is why it renders fast and edits awkwardly, while a NeRF field is compact and slow to query. Neither representation escapes the geometry above: both are ways of answering what lies along each pixel ray, the question one image alone leaves open.',
          },
        ]}
        />
        <Formula lines={[
          'Pinhole: u = cx + f X/Z, v = cy + f Y/Z; scaling (X, Y, Z) by k > 0 changes nothing -- one pixel, one ray',
          'Rectified stereo: disparity d = u_left - u_right = f B / Z, depth Z = f B / d; B = 0 or d <= 0 means depth undefined',
          'Depth error: |dZ| ~= Z^2 / (f B) * |dd| -- quadratic in depth, inverse in baseline and focal length',
          'Quantized disparity interval: Z in [fB/(d + q/2), fB/(d - q/2)], asymmetric, unbounded once d <= q/2',
          'Epipolar: every depth on the left ray projects onto one line in the right image; rectification makes it the row',
          'Volume rendering: alpha_i = 1 - exp(-sigma_i delta), T_i = prod_{j<i} (1 - alpha_j), pixel = sum T_i alpha_i c_i + T_final * background',
          'Splat pixel (stand-in): alpha = opacity * exp(-r^2 / (2 sigma_px^2)), sigma_px ~= f s / Z, composited front-to-back',
        ]}
        />
        <Note tone="accent" label="Check" title="A stereo rig measures disparity to within 1 px. At 6 m that is 0.375 m of depth error here. A colleague moves the same rig to survey a facade at 24 m and budgets 1.5 m of error, scaling linearly with distance. What is the real figure, and what two changes recover the original precision?">
          <p>{showAnswer
            ? 'Depth error per pixel is Z^2/(fB), quadratic, not linear: at 24 m it is 6.00 m per pixel here, sixteen times the 6 m figure, not four. The exact integer-disparity interval at 24 m is [21.33, 27.43] m. Recovering 0.375 m/px needs a sixteen-fold gain from the linear terms: widen the baseline sixteen-fold (0.12 m to about 1.9 m, paying in occlusion and a nearest searchable depth that rises with B), lengthen the focal length, or cut disparity error sixteen-fold with subpixel refinement and better matching -- in practice a mix, since each linear knob has its own price. Budgeting linearly with distance is the standard way far-field depth specs go wrong.'
            : 'Ask how the error scales when depth doubles, and which quantities in the denominator can be traded against it.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../conv2d">Conv2D</a>{' '}
          (the image this geometry produces, and what convolution assumes about it),{' '}
          <a href="../clip-encoder">CLIP encoder</a>{' '}
          (image embeddings with semantics but no rays, depth or scale), and{' '}
          <a href="../multimodal-llm">multimodal LLM</a>{' '}
          (vision tokens entering a language model, geometry mostly left behind).
        </p>
      </Plate>
    </div>
  );
}
