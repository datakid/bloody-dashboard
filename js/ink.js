// Takes the density field Blood computes every frame and inks it on the GPU:
// blur each colour separately, find its edge, then outline, shade and extrude it.
const Ink = (fw, fh, W, H) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const half = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");

  const HEAD = "#version 300 es\nprecision highp float;precision highp int;precision highp usampler2D;\n";
  const VERT = HEAD + "void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}";

  const GATHER = HEAD + `
uniform usampler2D uField,uWho;
layout(location=0) out vec4 A; layout(location=1) out vec4 B;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),size=textureSize(uField,0); A=B=vec4(0.);
  for(int i=-4;i<=4;i++){
    ivec2 q=ivec2(clamp(p.x+i,0,size.x-1),p.y);
    float o=min(float(texelFetch(uField,q,0).r)/26.,1.)*exp(-float(i*i)/5.8)*.2343;
    uint k=texelFetch(uWho,q,0).r;
    A+=o*vec4(equal(uvec4(k),uvec4(0,1,2,3))); B+=o*vec4(equal(uvec4(k),uvec4(4,5,6,7)));
  }
}`;

  const BLUR = HEAD + `
uniform sampler2D uA,uB; uniform vec2 uSize,uDir; uniform float uSigma;
layout(location=0) out vec4 A; layout(location=1) out vec4 B;
void main(){
  vec2 uv=gl_FragCoord.xy/uSize; A=B=vec4(0.); float sum=0.; int n=int(ceil(uSigma*2.5));
  for(int i=-n;i<=n;i++){
    float w=exp(-float(i*i)/(2.*uSigma*uSigma)); vec2 q=uv+uDir*float(i)/uSize;
    A+=texture(uA,q)*w; B+=texture(uB,q)*w; sum+=w;
  }
  A/=sum; B/=sum;
}`;

  const PAINT = HEAD + `
uniform sampler2D uA,uB,uC,uD; uniform vec2 uRes; uniform float uTime,uFloor,uDim,uDepth; uniform int uLook,uFocus;
uniform vec3 uCol[8],uInk,uPaper; uniform int uRank[8];
out vec4 outColor;
float hash(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float pick(vec4 a,vec4 b,int k){return k<4?a[k]:b[k-4];}
void best(vec4 a,vec4 b,out float f,out int k){f=0.;k=0;for(int i=0;i<8;i++){float v=pick(a,b,i);if(v>f){f=v;k=i;}}}
float whole(vec2 px){vec2 uv=px/uRes;return dot(texture(uA,uv)+texture(uB,uv),vec4(1.));}
float wide(vec2 px,int k){vec2 uv=px/uRes;return pick(texture(uC,uv),texture(uD,uv),k);}
float dots(vec2 p,float pitch,float r){vec2 q=mat2(.7071,-.7071,.7071,.7071)*p/pitch;
  return (1.-smoothstep(r-.09,r+.09,length(fract(q)-.5)))*step(.06,r);}
float lines(vec2 p,float pitch,float w){float d=abs(fract((p.x+p.y)*.7071/pitch)-.5)*2.;return 1.-smoothstep(w-.14,w+.14,d);}

vec3 manga(vec2 px,int k,float f,float lam){
  vec3 base=uCol[k]; int r=uRank[k]; float luma=dot(base,vec3(.3,.6,.1));
  vec3 deep=mix(base,uInk,.62),c=base;
  if(r==2)c=mix(c,deep,dots(px,13.,.25)*.55);
  else if(r==3)c=mix(c,deep,lines(px,15.,.2)*.5);
  else if(r==4)c=mix(c,uPaper,dots(px,15.,.2)*.5);
  else if(r==5)c=mix(c,uPaper,lines(px,17.,.3)*.5);
  else if(r==6)c=mix(c,uPaper,lines(vec2(-px.x,px.y),14.,.2)*.5);
  else if(r==7)c=mix(c,deep,dots(px,18.,.17)*.5);
  float sh=smoothstep(.02,1.05,-lam);
  c=mix(c,luma<.3?mix(base,uPaper,.3):deep,dots(px,11.,sh*.66)*.85);
  float brush=noise(px/vec2(46.,17.)+float(k)*9.);
  float shine=smoothstep(.5,.56,lam-brush*.22)*smoothstep(.95,.985,f);
  c=mix(c,uPaper,shine*.92);
  float e=.79-.16*lam;
  return mix(uInk,c,smoothstep(e-.05,e+.05,f));
}
vec3 liquid(vec2 px,int k,float f,float lam){
  vec3 base=uCol[k],deep=mix(base*.5,uPaper,.25); float y=px.y/uRes.y;
  vec3 c=mix(base*1.05,mix(base,deep,.6),smoothstep(.3,.95,y));
  vec2 q=px/130.; q+=vec2(noise(q+uTime*.16),noise(q.yx-uTime*.13))*1.7;
  float swirl=noise(q*1.3);
  c=mix(c,mix(base,vec3(1.),.3),smoothstep(.52,.55,swirl)*(1.-smoothstep(.61,.64,swirl))*.35);
  c=mix(c,deep,smoothstep(.22,.3,-lam)*.5);
  c=mix(c,mix(base,vec3(1.),.35),smoothstep(.55,.62,-lam)*.55);
  for(int i=0;i<2;i++){
    float s=i==0?74.:46.; vec2 g=px/s+vec2(0.,uTime*(i==0?.32:.5)),id=floor(g),o=vec2(hash(id+3.),hash(id+8.))*.5+.25;
    float r=.07+.09*hash(id+5.),d=length(fract(g)-o);
    if(hash(id+float(i)*7.)>.66)c=mix(c,mix(base,vec3(1.),.6),(1.-smoothstep(.02,.045,abs(d-r)))*.5*smoothstep(.9,.99,f));
  }
  c=mix(c,vec3(1.,.97,.95),smoothstep(.56,.62,lam)*smoothstep(.95,.985,f)*.85);
  return mix(deep*.7,c,smoothstep(.62,.74,f));
}
vec3 tissue(vec2 px,int k,float f,float lam){
  vec3 base=uCol[k],deep=mix(base,uInk,.5); vec2 g=px/50.+vec2(uTime*.05,-uTime*.08),id=floor(g),fr=fract(g);
  float a=9.,b=9.; vec2 cell=vec2(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 n=vec2(x,y),o=vec2(hash(id+n),hash(id+n+19.)); o=.5+.34*sin(uTime*.5+6.28*o);
    float d=length(n+o-fr); if(d<a){b=a;a=d;cell=id+n;}else if(d<b)b=d;
  }
  float tone=hash(cell+2.);
  vec3 c=mix(mix(base,vec3(1.),.42),base,.25+.5*tone);
  c=mix(c,mix(base,vec3(1.),.72),(1.-smoothstep(.0,.3,a))*.35);
  c=mix(mix(base,uInk,.12),c,smoothstep(.05,.15,b-a));
  c=mix(c,deep,(1.-smoothstep(.1,.14,a))*.6);
  c=mix(c,deep,smoothstep(.1,.9,-lam)*.28);
  c=mix(c,vec3(1.),smoothstep(.6,.68,lam)*smoothstep(.95,.985,f)*.75);
  return mix(deep,c,smoothstep(.68,.8,f));
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y),at=px;
  // Redrawn-by-hand wobble: a new line every eighth of a second.
  if(uLook==1){float b=floor(uTime*7.)*13.7;at+=(vec2(noise(px/34.+b),noise(px/34.-b))-.5)*3.2;}
  vec2 uv=at/uRes; float f; int k; best(texture(uA,uv),texture(uB,uv),f,k);
  float body=smoothstep(.45,.55,whole(at)),side=0.; int sk=k;
  for(int i=1;i<=12;i++){
    vec2 q=at-vec2(1.35,1.05)*uDepth*float(i); float s=smoothstep(.45,.55,whole(q));
    if(s>side){side=s;float u;best(texture(uA,q/uRes),texture(uB,q/uRes),u,sk);}
  }
  vec2 grad=vec2(wide(at+vec2(5,0),k)-wide(at-vec2(5,0),k),wide(at+vec2(0,5),k)-wide(at-vec2(0,5),k))/.115;
  float lam=clamp(dot(-grad,normalize(vec2(-.72,-.7))),-1.2,1.2);
  vec3 c=uLook==1?manga(px,k,f,lam):uLook==2?liquid(px,k,f,lam):tissue(px,k,f,lam);
  vec3 wall=uLook==1?uInk:mix(uCol[sk]*.5,uInk,uLook==2?.0:.35);
  if(uFocus<8){ if(k!=uFocus)c=mix(c,uPaper,uDim); if(sk!=uFocus)wall=mix(wall,uPaper,uDim); }
  float a=max(body,side)*(1.-smoothstep(uFloor-1.,uFloor+1.,px.y));
  outColor=vec4(mix(wall,c,body)*a,a);
}`;

  const program = (frag) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error("shader: " + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error("link: " + gl.getProgramInfoLog(p));
    const seen = {};
    return { p, u: (name) => seen[name] ??= gl.getUniformLocation(p, name) };
  };
  const texture = (w, h, kind, filter) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, filter);
    for (const s of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, s, gl.CLAMP_TO_EDGE);
    return t;
  };
  const target = (w, h) => {
    const tex = [0, 1].map(() => texture(w, h, half ? gl.RGBA16F : gl.RGBA8, gl.LINEAR)), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    return { w, h, tex, fb };
  };

  let gather, blur, paint;
  try { gather = program(GATHER); blur = program(BLUR); paint = program(PAINT); }
  catch (e) { console.warn(e.message); return null; }
  gl.bindVertexArray(gl.createVertexArray());
  const raw = [texture(fw, fh, gl.R32UI, gl.NEAREST), texture(fw, fh, gl.R32UI, gl.NEAREST)];
  const hw = fw >> 1, hh = fh >> 1;
  const t1 = target(fw, fh), t2 = target(fw, fh), w1 = target(hw, hh), w2 = target(hw, hh);

  const pass = (prog, to, inputs) => {
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null);
    gl.viewport(0, 0, to ? to.w : W, to ? to.h : H);
    Object.entries(inputs).forEach(([name, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u(name), i);
    });
  };
  const go = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  const smear = (from, to, x, y, sigma) => {
    pass(blur, to, { uA: from.tex[0], uB: from.tex[1] });
    gl.uniform2f(blur.u("uSize"), to.w, to.h); gl.uniform2f(blur.u("uDir"), x, y); gl.uniform1f(blur.u("uSigma"), sigma);
    go();
  };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  const draw = (field, who, o) => {
    [field, who].forEach((data, i) => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, raw[i]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, fw, fh, gl.RED_INTEGER, gl.UNSIGNED_INT, data);
    });
    pass(gather, t1, { uField: raw[0], uWho: raw[1] }); go();
    smear(t1, t2, 0, 1, 1.7);
    smear(t2, w1, 1, 0, 4.6);
    smear(w1, w2, 0, 1, 4.6);
    pass(paint, null, { uA: t2.tex[0], uB: t2.tex[1], uC: w2.tex[0], uD: w2.tex[1] });
    gl.uniform2f(paint.u("uRes"), W, H);
    gl.uniform1f(paint.u("uTime"), o.time); gl.uniform1f(paint.u("uFloor"), o.floor); gl.uniform1f(paint.u("uDim"), o.dim); gl.uniform1f(paint.u("uDepth"), o.depth);
    gl.uniform1i(paint.u("uLook"), o.look); gl.uniform1i(paint.u("uFocus"), o.focus);
    gl.uniform3fv(paint.u("uCol[0]"), o.colors.flatMap(rgb)); gl.uniform1iv(paint.u("uRank[0]"), o.ranks);
    gl.uniform3fv(paint.u("uInk"), rgb(o.ink)); gl.uniform3fv(paint.u("uPaper"), rgb(o.paper));
    go();
  };
  return { canvas, draw };
};
