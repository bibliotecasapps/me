(() => {
  const canvas = document.querySelector('#smoke');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl', {alpha:false,antialias:false,powerPreference:'low-power',preserveDrawingBuffer:false});
  if (!gl) return;
  const vertex = 'attribute vec2 position;void main(){gl_Position=vec4(position,0.0,1.0);}';
  const fragment = `
precision mediump float;
uniform vec2 resolution;
uniform vec2 pointer;
uniform float time;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}
float fbm(vec2 p){
  float a=.5,v=0.;
  mat2 r=mat2(.8,.6,-.6,.8);
  for(int i=0;i<5;i++){v+=a*noise(p);p=r*p*2.03+vec2(13.2,7.1);a*=.49;}
  return v;
}
void main(){
  vec2 uv=gl_FragCoord.xy/resolution;
  float aspect=resolution.x/resolution.y;
  vec2 p=vec2(uv.x*max(aspect,1.0),uv.y);
  float t=time*.065;
  vec2 q=vec2(fbm(p*2.3+vec2(t,-t*.45)),fbm(p*2.3+vec2(-t*.6,t*.55)+6.));
  vec2 r=vec2(fbm(p*3.1+q*2.5+vec2(t*.6,0.)),fbm(p*2.2+q*2.+vec2(5.2,-t*.7)));
  float vapor=fbm(p*3.5+r*2.6+vec2(-t,0.));
  float center=.51+(pointer.y-.5)*.38;
  float wave=(q.y-.5)*.27+sin(p.x*2.7+t*.8)*.035;
  float band=exp(-pow((uv.y-center+wave)*4.6,2.));
  float nearPointer=exp(-dot((uv-pointer)*vec2(1.2,1.),(uv-pointer)*vec2(1.2,1.))*5.);
  float body=smoothstep(.16,.86,vapor);
  float amount=band*(.13+body*.78)*(.66+nearPointer*.42);
  float wisps=pow(max(0.,1.-abs(vapor-.56)*2.),5.)*band*.09;
  vec3 red=mix(vec3(.43,.014,.065),vec3(.88,.09,.24),r.x);
  vec3 color=vec3(.013,.009,.014)+red*amount+vec3(.36,.025,.09)*wisps;
  float edge=1.-smoothstep(.18,.86,length((uv-.5)*vec2(.9,1.)));
  color*=.54+edge*.46;
  gl_FragColor=vec4(color,1.);
}`;
  function shader(type, source) {
    const value=gl.createShader(type);gl.shaderSource(value,source);gl.compileShader(value);
    if(!gl.getShaderParameter(value,gl.COMPILE_STATUS)){gl.deleteShader(value);return null;}
    return value;
  }
  const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment);
  if(!vs||!fs)return;
  const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return;
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  const res=gl.getUniformLocation(program,'resolution'),mouse=gl.getUniformLocation(program,'pointer'),clock=gl.getUniformLocation(program,'time');
  let target={x:.5,y:.49},current={x:.5,y:.49},frame=0,last=0,start=performance.now(),lost=false;
  function resize(){
    const factor=Math.min(window.devicePixelRatio||1,1.5);
    canvas.width=Math.round(window.innerWidth*factor*.8);canvas.height=Math.round(window.innerHeight*factor*.8);
    gl.viewport(0,0,canvas.width,canvas.height);
  }
  function pointer(event){
    if(reduced)return;
    target.x=event.clientX/window.innerWidth;
    target.y=1-event.clientY/window.innerHeight;
    document.documentElement.style.setProperty('--mouse-x',(target.x*100)+'%');
    document.documentElement.style.setProperty('--mouse-y',((1-target.y)*100)+'%');
  }
  function render(now){
    frame=0;
    if(lost||document.hidden)return;
    if(now-last>1000/(window.innerWidth<700?30:45)||reduced){
      current.x+=(target.x-current.x)*.06;current.y+=(target.y-current.y)*.06;
      gl.uniform2f(res,canvas.width,canvas.height);gl.uniform2f(mouse,current.x,current.y);
      gl.uniform1f(clock,reduced?0:(now-start)/1000);
      gl.drawArrays(gl.TRIANGLES,0,6);last=now;
    }
    if(!reduced)frame=requestAnimationFrame(render);
  }
  resize();document.body.classList.add('has-webgl');
  window.addEventListener('resize',()=>{resize();if(reduced)render(performance.now());},{passive:true});
  window.addEventListener('pointermove',pointer,{passive:true});
  window.addEventListener('pointerdown',pointer,{passive:true});
  window.addEventListener('pointerout',event=>{if(!event.relatedTarget){target={x:.5,y:.49};}},{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;}else if(!frame)render(performance.now());});
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;cancelAnimationFrame(frame);document.body.classList.remove('has-webgl');});
  render(performance.now());
})();
