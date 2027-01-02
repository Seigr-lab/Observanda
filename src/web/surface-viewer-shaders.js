// WebGL2 programs of the interactive surface view.
const HEAD=`#version 300 es
precision highp float;precision highp int;precision highp sampler2DShadow;
`;
// The surface. Two states of the mesh travel together, so that one can move into the other.
export const SURFACE_VERTEX=HEAD+`
layout(location=0) in vec3 p0; layout(location=1) in vec3 p1; layout(location=2) in vec3 n0; layout(location=3) in vec3 n1;
layout(location=4) in vec4 c; layout(location=5) in vec3 g;
uniform mat4 vp; uniform float m; uniform int cyclic;
out vec3 wp, nv, grid; out float tv, ao, miss; out vec2 cs;
void main(){
  vec3 p = mix(p0,p1,m); wp = p; nv = mix(n0,n1,m); grid = g;
  float a = c.x < -1.0 ? c.y : c.x, b = c.y < -1.0 ? c.x : c.y;
  tv = mix(a,b,m); ao = mix(c.z,c.w,m); miss = c.y < -1.0 ? 1.0 : 0.0;
  cs = mix(vec2(cos(6.2831853*a), sin(6.2831853*a)), vec2(cos(6.2831853*b), sin(6.2831853*b)), m);
  gl_Position = vp * vec4(p,1.0);
}
`;
// Light, shadow, measured lines and cuts on the surface. peel keeps only what lies
// behind the pass before it (see seeThrough in the renderer).
export const SURFACE_FRAGMENT=HEAD+`
in vec3 wp, nv, grid; in float tv, ao, miss; in vec2 cs;
uniform sampler2D pal; uniform highp sampler2D lineU, lineV; uniform sampler2DShadow shadow;
uniform mat4 lvp; uniform vec3 eye, key, fill; uniform int cyclic, showLines, dark; uniform vec2 slice; uniform float opacity, px; uniform highp sampler2D prev; uniform int peel;
out vec4 o;
const vec2 disk[12] = vec2[](vec2(-.33,-.94),vec2(.56,-.74),vec2(-.84,-.40),vec2(.08,-.43),vec2(.93,-.14),vec2(-.45,.02),vec2(.41,.10),vec2(-.93,.30),vec2(-.10,.42),vec2(.70,.52),vec2(-.52,.82),vec2(.17,.97));
float shadowed(vec3 p, vec3 n){
  vec4 q = lvp * vec4(p + n*0.012, 1.0); vec3 s = q.xyz/q.w*0.5+0.5;
  if (s.z > 1.0) return 1.0;
  float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)*6.2831853; mat2 R = mat2(cos(a),sin(a),-sin(a),cos(a));
  float sum = 0.0; for (int i=0;i<12;i++) sum += texture(shadow, vec3(s.xy + R*disk[i]*0.006, s.z - 0.0022));
  return sum/12.0;
}
vec3 env(vec3 r){
  vec3 sky = dark==1 ? vec3(.30,.35,.46) : vec3(.72,.78,.90), ground = dark==1 ? vec3(.07,.065,.07) : vec3(.34,.30,.26);
  vec3 c = mix(ground, sky, smoothstep(-0.35,0.75,r.y));
  c += vec3(1.0,.97,.92) * pow(max(dot(r,key),0.0), 24.0) * 0.9;
  c += vec3(.75,.85,1.0) * pow(max(dot(r,fill),0.0), 10.0) * 0.35;
  return c;
}
float lineDist(highp sampler2D t, float u, float w){
  int i = int(floor(u*4.0+0.5)); i = clamp(i, 0, textureSize(t,0).x-1);
  return abs(u - texelFetch(t, ivec2(i,0), 0).r) / w;
}
void main(){
  vec3 V = normalize(eye - wp), N = normalize(nv);
  vec2 gw = max(fwidth(grid.xy), vec2(1e-5));  /* taken here: derivatives inside branches are unreliable */
  if (peel==1 && gl_FragCoord.z <= texelFetch(prev, ivec2(gl_FragCoord.xy), 0).r + 1e-7) discard;  /* already drawn by a nearer pass */
  if (dot(N,V) < 0.0) N = -N;
  vec3 alb;
  float t = tv;
  if (cyclic==1) t = fract(atan(cs.y, cs.x)/6.2831853 + 1.0);
  alb = texture(pal, vec2(cyclic==1 ? t : clamp(t,0.0,1.0)*(511.0/512.0)+0.5/512.0, 0.5)).rgb;
  if (miss > 0.5) alb = vec3(0.23);
  float wall = step(1.5, grid.z), under = step(0.5, grid.z) * (1.0 - wall);
  alb = mix(alb, alb*0.72 + 0.015, wall);
  alb = mix(alb, alb*0.9, under);
  /* lines drawn in the surface itself, so they lie exactly on it */
  float lum = dot(alb, vec3(.2126,.7152,.0722)), ink = 0.0;
  if (showLines==1 && wall < 0.5) {
    float d = min(lineDist(lineU, grid.x, gw.x), lineDist(lineV, grid.y, gw.y));
    ink = 1.0 - smoothstep(0.5*px, 0.5*px+1.0, d);
    vec3 lc = mix(mix(alb, vec3(1.0), 0.6), alb*0.22, smoothstep(0.07,0.17,lum));
    alb = mix(alb, lc, ink*0.88);
  }
  float sh = shadowed(wp, N);
  float nl = max(dot(N,key),0.0), nf = max(dot(N,fill),0.0), nv_ = max(dot(N,V),0.001);
  vec3 sky = dark==1 ? vec3(.80,.86,1.0) : vec3(.93,.96,1.0), ground = dark==1 ? vec3(.50,.45,.44) : vec3(.74,.66,.58);
  vec3 amb = mix(ground*0.75, sky, N.y*0.5+0.5) * 0.52;
  vec3 irr = (amb + vec3(1.0,.96,.90)*0.62*nl*mix(0.28,1.0,sh) + vec3(.80,.88,1.0)*0.20*nf) * ao;
  vec3 col = alb * irr;
  vec3 Hh = normalize(key+V); float nh = max(dot(N,Hh),0.0), a2 = 0.028;
  float D = a2 / (3.14159 * pow(nh*nh*(a2-1.0)+1.0, 2.0));
  float F = 0.04 + 0.96*pow(1.0-max(dot(V,Hh),0.0),5.0);
  col += vec3(1.0,.97,.93) * min(D*F*0.25/max(nv_,0.25), 0.35) * nl * sh * 0.75;
  float Fr = 0.028 + 0.30*pow(1.0-nv_,4.0);
  col += env(reflect(-V,N)) * Fr * ao * mix(0.55,1.0,sh) * 0.55;
  /* glowing cuts */
  if (wall < 0.5) for (int i=0;i<2;i++){
    float at = i==0 ? slice.x : slice.y; if (at < 0.0) continue;
    float u = i==0 ? grid.y : grid.x; float d = abs(u-at)/(i==0 ? gw.y : gw.x)/px;
    vec3 hue = i==0 ? vec3(1.0,0.05,0.30) : vec3(1.0,0.32,0.0);
    col = mix(col, hue, exp(-d*d/26.0)*0.85);
    col = mix(col, vec3(1.25), 1.0 - smoothstep(0.9,1.9,d)); ink = max(ink, exp(-d*d/26.0));
  }
  float mx = max(col.r, max(col.g, col.b));
  if (mx > 0.78) col *= (0.78 + 0.22*(1.0-exp(-(mx-0.78)/0.22)))/mx;
  col = mix(12.92*col, 1.055*pow(col, vec3(1.0/2.4))-0.055, step(0.0031308, col));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(93.989,67.345)))*24634.6345)-0.5)/255.0;
  float al = 1.0;
  if (opacity < 0.999) al = clamp(opacity + 0.45*pow(1.0-nv_,3.0) + 0.7*ink, 0.0, 1.0);
  o = vec4(col*al, al);
}
`;
// Depth only, for the shadow map.
export const DEPTH_FRAGMENT=HEAD+`
out vec4 o; void main(){ o = vec4(0.0); }
`;
// How near the floor the surface is, seen from above.
export const CONTACT_FRAGMENT=HEAD+`
in vec3 wp, nv, grid; in float tv, ao, miss; in vec2 cs; out vec4 o; void main(){ float k = 1.0 - clamp((wp.y + 0.14)/1.1, 0.0, 1.0); o = vec4(0.25+0.75*k*k, 0.0, 0.0, 1.0); }
`;
// One triangle over the whole target.
export const QUAD_VERTEX=HEAD+`
out vec2 uv; void main(){ vec2 p = vec2((gl_VertexID==1)?3.0:-1.0, (gl_VertexID==2)?3.0:-1.0); uv = p*0.5+0.5; gl_Position = vec4(p,0.0,1.0); }
`;
export const BLUR_FRAGMENT=HEAD+`
in vec2 uv; uniform sampler2D t; uniform vec2 d; out vec4 o; void main(){ float w[5] = float[](0.227,0.195,0.122,0.054,0.016); vec4 s = texture(t,uv)*w[0]; for(int i=1;i<5;i++){ s += (texture(t,uv+d*float(i))+texture(t,uv-d*float(i)))*w[i]; } o = s; }
`;
export const COPY_FRAGMENT=HEAD+`
in vec2 uv; uniform sampler2D t; out vec4 o; void main(){ o = texture(t, uv); }
`;
// The soft shadow on the floor.
export const FLOOR_VERTEX=HEAD+`
uniform mat4 vp; out vec3 wp; void main(){ vec2 p = vec2((gl_VertexID==1||gl_VertexID==3)?1.0:-1.0, gl_VertexID>1?1.0:-1.0)*3.2; wp = vec3(p.x, -0.14, p.y); gl_Position = vp*vec4(wp,1.0); }
`;
export const FLOOR_FRAGMENT=HEAD+`
in vec3 wp; uniform sampler2D contact; uniform sampler2DShadow shadow; uniform mat4 lvp; uniform float alpha; uniform int dark; out vec4 o;
void main(){
  vec4 q = lvp*vec4(wp,1.0); vec3 s = q.xyz/q.w*0.5+0.5; float sh = 0.0;
  if (all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0)))) { for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) sh += 1.0 - texture(shadow, vec3(s.xy+vec2(i,j)*0.007, s.z-0.002)); sh /= 25.0; }
  vec2 cuv = vec2(wp.x/4.0+0.5, 0.5-wp.z/4.0); float c = (all(greaterThan(cuv,vec2(0.0))) && all(lessThan(cuv,vec2(1.0)))) ? texture(contact, cuv).r : 0.0;
  float a = (c*(dark==1?0.62:0.34) + sh*(dark==1?0.34:0.17)) * alpha;
  o = vec4(0.0,0.0,0.0, clamp(a,0.0,0.75));
}
`;
// Grid lines and loose values.
export const LINE_VERTEX=HEAD+`
layout(location=0) in vec3 p; uniform mat4 vp; void main(){ gl_Position = vp*vec4(p,1.0); gl_PointSize = 5.0; }
`;
export const LINE_FRAGMENT=HEAD+`
uniform vec4 col; out vec4 o; void main(){ o = vec4(col.rgb*col.a, col.a); }
`;
// Readings and single given values, all drawn in one call.
export const BALL_VERTEX=HEAD+`
layout(location=0) in vec3 p; layout(location=1) in vec4 ball; layout(location=2) in vec3 tint; uniform mat4 vp; out vec3 n, wp, col; void main(){ n = p; wp = ball.xyz + p*ball.w; col = tint; gl_Position = vp*vec4(wp,1.0); }
`;
export const BALL_FRAGMENT=HEAD+`
in vec3 n, wp; in vec3 col; uniform vec3 eye, key; out vec4 o; void main(){ vec3 N = normalize(n), V = normalize(eye-wp); float l = 0.45 + 0.6*max(dot(N,key),0.0); float s = pow(max(dot(N, normalize(key+V)),0.0), 60.0)*0.55; float rim = pow(1.0-max(dot(N,V),0.0),3.0)*0.25; o = vec4(pow(col*l + s + rim, vec3(1.0/2.2)), 1.0); }
`;
