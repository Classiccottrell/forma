import * as THREE from 'three';
import { defineMaterial } from '../registry/instances.js';

const defaults = { color: '#021aa8', shine: '#0bffe5', fire: '#ff4a0a', scan: false };

class OpticsMaterial extends THREE.MeshStandardMaterial {
  // The plate sculptures carry nonzero ambient visibility. A constant zero selects the solid finish.
  readonly defaultAttributeValues = { optics: [0, 0, 0, 0] };
  readonly palette = {
    shine: { value: new THREE.Color() },
    fire: { value: new THREE.Color() },
    scan: { value: false },
  };

  setPalette(params: typeof defaults): void {
    this.color.set(params.color);
    // The studio shader mixes display RGB directly. Keep the base linear for Matter and texture maps.
    this.palette.shine.value.setStyle(params.shine, THREE.LinearSRGBColorSpace);
    this.palette.fire.value.setStyle(params.fire, THREE.LinearSRGBColorSpace);
    this.palette.scan.value = params.scan;
  }
}

const varyings = 'varying vec4 vOpticsPoint, vOpticsShape;';

// Rotate into the camera frame while keeping the studio's original local units and lens.
const vertex = `
  mat3 frame = mat3(modelViewMatrix);
  vec3 eye = normalize(vec3(frame[0].z, frame[1].z, frame[2].z));
  float sweep = 2.*atan(eye.x,eye.z)-asin(clamp(eye.y,-1.,1.));
  vOpticsPoint = vec4(frame*position/(optics.z>0. ? length(frame[0]) : 1.2), scan ? PI+2.76*sin(sweep) : -1.);
  vOpticsShape = optics;
`;

// Portfolio Optics studio reflections, with rim, phase, ambient visibility and bevel per plate.
const fragment = `
uniform vec3 shine, fire;
const vec3 cold=vec3(.86,.94,1.);
float blade(float x,float width,float blur){
  return 1.-smoothstep(width,width+blur,abs(x));
}
float opticsGrain(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
// Nearby softboxes shift with the point on the object, even across a perfectly planar face.
vec3 polishedSolid(vec3 n, vec3 base, vec3 eye, vec3 p){
  float grazing=1.-clamp(dot(n,eye),0.,1.);
  float rim=grazing*grazing;
  vec3 r=normalize(reflect(-eye,n)+.67*p);
  float u=.84*r.x+.54*r.y;
  float v=.84*r.y-.54*r.x;
  float depth=smoothstep(-.85,.85,p.z);
  float key=smoothstep(-.4,.9,dot(n,vec3(-.58,.67,.46)));
  float front=smoothstep(-.5,.35,r.z);
  float box=front*blade(u,.36,.36);
  float panel=box*smoothstep(.18,.58,v)*(1.-smoothstep(.59,.68,v));
  float strip=box*blade(v-.595,.005,.018);
  float side=r.x-.28*r.y;
  float kick=blade(side-.67,.018,.24)*smoothstep(-.78,-.12,r.y);
  float bounce=blade(v+.48,.03,.18)*front;
  vec3 hue=mix(base,shine,smoothstep(-.42,.95,v+.34*rim));
  vec3 glass=mix(base,hue,.72)*(.052+.32*key*key+.22*rim);
  glass+=hue*(panel*.92+strip+.47*bounce);
  glass+=cold*(panel*.48+strip*1.2+blade(v+.49,.004,.022)*front*.48);
  glass+=fire*(kick*.8+blade(side-.59,.006,.045)*kick*1.4);
  glass+=shine*blade(side+.79,.01,.09)*(.34+.5*key);
  float cut=dot(r,vec3(.81,.55,-.2));
  glass+=cold*(blade(cut+.23,.005,.017)*(.24+.58*rim)+blade(side+.84,.006,.023)*.62);
  glass*=.27+.73*depth;
  vec3 edge=mix(shine,fire,smoothstep(.2,.88,n.x-.51*n.y));
  glass+=rim*(edge*(.26+.74*key+kick)+cold*(rim*.49+strip));
  glass+=edge*blade(r.z+.49,.01,.041)*(.23+.37*rim);
  if(vOpticsPoint.w>0.) glass+=shine*blade(PI+2.9*p.y-vOpticsPoint.w,.02,.25);
  return sRGBTransferEOTF(vec4(1.-exp(-glass*1.83/(1.+.29*glass))+(opticsGrain(gl_FragCoord.xy)-.5)*.012,1.)).rgb;
}
vec3 opticsSurface(vec3 normal,vec3 base,vec3 eye){
  vec3 p=vOpticsPoint.xyz;
  vec4 shape=vOpticsShape;
  if(shape.z<=0.) return polishedSolid(normal,base,eye,p);
  vec3 view=normalize(vec3(0.,0.,19.23)-p);
  vec3 r=normalize(reflect(-view,normal)+.166*p);
  float incidence=abs(dot(normal,view));
  float fresnel=pow(max(0.,1.-incidence),3.);
  float bevel=abs(shape.w);
  float rim=shape.x;
  float phase=shape.y;
  float depth=smoothstep(-2.1,2.0,p.z);
  float ao=(.036+.964*depth*depth)*pow(shape.z,2.);
  float skylight=dot(normalize(p),vec3(.03,.85,.48))*.5+.5;
  float angle=r.y*.8+r.x*.54+r.z*.21;
  float axis=r.x*.82-r.y*.42+r.z*.42;
  float luma=sin(phase*5.+1.1)*.5+.5;
  float strip=blade(angle-.47,.035,.28);
  float strip2=blade(axis+.21,.04,.25);
  float thin=blade(angle+.56,.009,.055);
  float line=blade(axis-.7,.03,.08);
  float light=blade(angle+.14,.007,.06);
  float beam=blade(dot(r,vec3(-.92,.25,.3))-.51,.007,.09);
  float lamp=blade(dot(r,vec3(.293,.918,-.28))-.17,.015,.03);
  vec3 hue=mix(base,shine,smoothstep(-.33,.88,r.y*.66+.33*p.x+.32*sin(phase*3.)));
  vec3 pearl=.5+.5*cos(6.*angle+vec3(.4,2.8,4.8)+phase*3.);
  float heat=pow(max(0.,sin(phase*3.0+.22)),18.);
  vec3 glass=hue*(.04+1.1*strip2+.24*line+.94*fresnel);
  vec3 surface=mix(glass,fire,heat*.62)*(.17+.83*rim*rim);
  surface+=pearl*.16*(strip+thin);
  surface+=cold*(strip*strip2*2.9+thin*.81+light*.19+beam*.6+lamp*.32);
  surface+=fire*heat*(light+lamp);
  float groove=blade(rim-.943,.005,.016)+blade(rim-.89,.003,.007)*.41;
  surface+=groove*(hue*.8+cold*.34);
  surface*=mix(.15,1.03,bevel);
  surface+=pow(rim,14.)*mix(shine,fire,heat)*(.034+1.2*strip)*(.22+.78*luma);
  surface+=bevel*cold*(.15*line+strip*.12+3.3*thin*strip2);
  float sky=max(0.,dot(normal,vec3(-.32,.71,.62)));
  float sheen=blade(r.y+.67,.17,.26);
  surface+=cold*bevel*(sky*.13+sheen*.18);
  float glow=pow(rim,22.)*blade(angle+.29,.03,.32);
  surface+=hue*glow*(.63+2.*fresnel);
  surface+=pow(rim,28.)*pearl*blade(axis-.34,.005,.11)*1.33;
  surface*=ao*(.57+.43*luma);
  float silk=blade(axis+.51,.02,.21)*(.5+.5*r.z);
  vec3 spectrum=.5+.5*cos(vec3(.3,2.5,4.3)+phase*2.+angle*4.);
  surface+=(spectrum*.45+cold*.5)*silk*bevel*ao;
  surface+=hue*pow(rim,21.)*skylight*(.055+.12*strip)*(.5+.5*depth);
  surface+=cold*skylight*pow(rim,30.)*blade(angle+.8,.03,.12)*.42;
  surface+=mix(vec3(.31,.12,1.),shine,strip)*(.18+.26*luma)*ao*bevel*pow(1.-abs(sin(phase*2.)),3.);
  surface+=.001*base+vec3(.5,1.,.27)*blade(phase-vOpticsPoint.w,.022,.36)*(.12+bevel*.55);
  surface=1.-exp(-surface*2.2);
  surface=pow(surface,vec3(.95));
  surface+=(opticsGrain(gl_FragCoord.xy)-.5)*.018;
  return sRGBTransferEOTF(vec4(surface,1.)).rgb;
}
`;

export const optics = defineMaterial({
  id: 'optics',
  label: 'Optics',
  category: 'stylized',
  parameterSchema: {
    color: { kind: 'color', default: defaults.color, rebuild: false },
    shine: { kind: 'color', default: defaults.shine, rebuild: false },
    fire: { kind: 'color', default: defaults.fire, rebuild: false },
    scan: { kind: 'boolean', default: defaults.scan, rebuild: false },
  },
  defaultParameters: defaults,
  create(params, ctx) {
    const material = new OpticsMaterial({ metalness: 1, roughness: 0.2, side: THREE.DoubleSide, toneMapped: false });
    material.setPalette(params);
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, material.palette);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 optics; uniform bool scan; ${varyings}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${varyings}\n${fragment}`)
        .replace('#include <opaque_fragment>', `
          outgoingLight = opticsSurface(normal,sRGBTransferOETF(diffuseColor).rgb,normalize(vViewPosition));
          #ifdef USE_ROUGHNESSMAP
            outgoingLight = mix(outgoingLight,diffuseColor.rgb*.25,texelRoughness.r*.55);
          #endif
          #include <opaque_fragment>`);
    };
    ctx.registry.track(material);
    return material;
  },
  update(material, params) {
    (material as OpticsMaterial).setPalette(params);
  },
});
