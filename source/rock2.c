// Procedural rock sculptor. Usage: rock <floor|ceil> <texsize> <gridN> <outprefix>
// 1) macro form  2) hydraulic erosion  3) fracture + micro relief  4) maps
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#include <omp.h>
typedef struct {float x,y,z;} v3;
static inline float cl(float x,float a,float b){return x<a?a:x>b?b:x;}
static inline float mixf(float a,float b,float t){return a+(b-a)*t;}
static inline float ss(float a,float b,float x){x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x);}
static inline uint32_t h3(int x,int y,int z){uint32_t h=(uint32_t)x*374761393u+(uint32_t)y*668265263u+(uint32_t)z*2147483647u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=2246822519u;return h^(h>>13);}
static inline float hf(uint32_t h){return (h&0xffffff)/(float)0xffffff;}
static inline float gd(uint32_t h,float x,float y){float a=hf(h)*6.2831853f;return cosf(a)*x+sinf(a)*y;}
static float n2(float x,float y,int s){int i=(int)floorf(x),j=(int)floorf(y);float fx=x-i,fy=y-j;
 float u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);
 return 1.5f*mixf(mixf(gd(h3(i,j,s),fx,fy),gd(h3(i+1,j,s),fx-1,fy),u),mixf(gd(h3(i,j+1,s),fx,fy-1),gd(h3(i+1,j+1,s),fx-1,fy-1),u),v);}
static float fbm(float x,float y,int o,int s){float a=.5f,r=0;for(int i=0;i<o;i++){r+=a*n2(x,y,s+i*17);float t=x*1.62f-y*1.18f;y=x*1.18f+y*1.62f;x=t;a*=.5f;}return r;}
static float ridged(float x,float y,int o,int s){float a=.5f,r=0,w=1;for(int i=0;i<o;i++){float n=1-fabsf(n2(x,y,s+i*13));n*=n;n*=w;w=cl(n*1.8f,0,1);r+=a*n;float t=x*1.7f-y*1.12f;y=x*1.12f+y*1.7f;x=t;a*=.5f;}return r;}
// chiselled rock: lower envelope of tilted paraboloids. Continuous, with crisp creases; edge = distance to crease
static float shard(float x,float y,int s,float*edge){int i=(int)floorf(x),j=(int)floorf(y);float m1=9,m2=9;
 for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){uint32_t h=h3(i+a,j+b,s);float dx=x-(i+a+.15f+.7f*hf(h)),dy=y-(j+b+.15f+.7f*hf(h*7919u+13u));
  float an=hf(h*104729u+7u)*6.2831853f,m=.15f+.75f*hf(h*31337u+3u);float v=(cosf(an)*dx+sinf(an)*dy)*m+1.05f*(dx*dx+dy*dy)+(hf(h*51u+9u)-.5f)*.42f;
  if(v<m1){m2=m1;m1=v;}else if(v<m2)m2=v;}
 *edge=m2-m1;return m1-.12f;}

static float *SH1,*SH2,*SC1,*SC2;
static float*ld(const char*f,long n){float*p=malloc(4*n);FILE*o=fopen(f,"rb");if(fread(p,4,n,o)!=(size_t)n)exit(3);fclose(o);return p;}
static inline float tx(const float*A,int ch,int k,float u,float v){u=(u-floorf(u))*1024-.5f;v=(v-floorf(v))*1024-.5f;int i=floorf(u),j=floorf(v);float fx=u-i,fy=v-j;
 #define TT(a,b) A[((((j+(b))&1023)*1024)+((i+(a))&1023))*ch+k]
 return mixf(mixf(TT(0,0),TT(1,0),fx),mixf(TT(0,1),TT(1,1),fx),fy);}
static int ceilM,macroOnly;
// world window for the erosion grid
static const float X0=-32,X1=32,Z0=-38,Z1=10;
#define EN 2048
static float*H,*HB;
static float macro(float x,float z){
 float wx=x+1.4f*fbm(x*.16f,z*.16f,3,5),wz=z+1.4f*fbm(x*.16f+9,z*.16f+4,3,8);
 if(!ceilM){
  float far=ss(-3,-26,z);
  float h=-4.0f;
  // valley under the figure, shoulders rising to both sides
  float side=fabsf(wx+.35f);
  h+=.95f*ss(1.6f,7.5f,side)*(1-.35f*far);
  h+=(ridged(wx*.13f,wz*.13f,5,21)-.42f)*mixf(2.2f,5.9f,far);
  // left alp and right crest
  float d=hypotf((wx+5.2f)*.8f,(wz+5.f)*.75f);h+=2.2f*expf(-d*d*.16f);
  d=hypotf((wx-4.9f)*.8f,(wz+3.2f)*.9f);h+=1.35f*expf(-d*d*.22f);
  d=hypotf((wx+13.f)*.4f,(wz+17.f)*.4f);h+=4.0f*expf(-d*d*.3f);
  d=hypotf((wx-15.f)*.4f,(wz+21.f)*.4f);h+=4.6f*expf(-d*d*.3f);
  // keep the lens clear
  h-=1.5f*ss(2.5f,8.f,z);
  return h;}
 // ceiling: returned as depth below the roof line (positive = hangs lower)
 float h=.15f;
 h+=(ridged(wx*.15f,wz*.15f,5,51)-.40f)*4.3f;
 float d=hypotf((wx-5.4f)*.62f,(wz+2.4f)*.55f);h+=3.9f*expf(-d*d*.22f);
 d=hypotf((wx+6.6f)*.5f,(wz+4.6f)*.5f);h+=2.9f*expf(-d*d*.26f);
 d=hypotf((wx-9.5f)*.35f,(wz+10.f)*.35f);h+=3.6f*expf(-d*d*.35f);
 d=hypotf((wx+12.f)*.35f,(wz+13.f)*.35f);h+=3.2f*expf(-d*d*.35f);
 // the cleft that lets light down on the figure
 float cx=wx+.2f+.5f*sinf(wz*.35f);h-=3.4f*expf(-cx*cx*.34f)*ss(-16,-1,z);
 h-=2.6f*ss(1.5f,6.f,z);
 h=h*mixf(1.f,.80f,ss(-5,-16,z))-2.6f*ss(-7,-22,z);
 return h;}
static float smp(const float*A,int N,float u,float v){u=cl(u,0,1)*(N-1);v=cl(v,0,1)*(N-1);int i=(int)u,j=(int)v;if(i>N-2)i=N-2;if(j>N-2)j=N-2;float fx=u-i,fy=v-j;
 // Catmull-Rom for smooth normals
 float c[4];for(int b=-1;b<=2;b++){int jj=j+b;jj=jj<0?0:jj>N-1?N-1:jj;float p[4];for(int a=-1;a<=2;a++){int ii=i+a;ii=ii<0?0:ii>N-1?N-1:ii;p[a+1]=A[jj*(long)N+ii];}
  c[b+1]=p[1]+.5f*fx*(p[2]-p[0]+fx*(2*p[0]-5*p[1]+4*p[2]-p[3]+fx*(3*(p[1]-p[2])+p[3]-p[0])));}
 return c[1]+.5f*fy*(c[2]-c[0]+fy*(2*c[0]-5*c[1]+4*c[2]-c[3]+fy*(3*(c[1]-c[2])+c[3]-c[0])));}
static void blur(float*A,int N,int r);
static void erode(int drops){int N=EN;float cell=(X1-X0)/N;
 for(long i=0;i<(long)N*N;i++)H[i]/=cell; // work in cell units
 int R=3;float bw[49];float s=0;for(int b=-R;b<=R;b++)for(int a=-R;a<=R;a++){float w=fmaxf(0,R+.3f-sqrtf(a*a+b*b));bw[(b+R)*7+a+R]=w;s+=w;}for(int i=0;i<49;i++)bw[i]/=s;
 uint32_t sd=1234567;
 for(int k=0;k<drops;k++){
  #define RN (sd=sd*1664525u+1013904223u,(sd>>8)/(float)0xffffff)
  float x=RN*(N-9)+4,y=RN*(N-9)+4,dx=0,dy=0,sp=1,wa=1,sed=0;
  for(int l=0;l<72;l++){int i=(int)x,j=(int)y;float u=x-i,v=y-j;long p=j*(long)N+i;
   float a=H[p],b=H[p+1],c=H[p+N],d=H[p+N+1];float gx=(b-a)*(1-v)+(d-c)*v,gy=(c-a)*(1-u)+(d-b)*u;float h0=a*(1-u)*(1-v)+b*u*(1-v)+c*(1-u)*v+d*u*v;
   dx=dx*.08f-gx*.92f;dy=dy*.08f-gy*.92f;float L=sqrtf(dx*dx+dy*dy);if(L<1e-5f)break;dx/=L;dy/=L;x+=dx;y+=dy;
   if(x<4||y<4||x>N-6||y>N-6)break;
   int i2=(int)x,j2=(int)y;float u2=x-i2,v2=y-j2;long q=j2*(long)N+i2;float h1=H[q]*(1-u2)*(1-v2)+H[q+1]*u2*(1-v2)+H[q+N]*(1-u2)*v2+H[q+N+1]*u2*v2;
   float dh=h1-h0;float cap=fmaxf(-dh*sp*wa*4.f,.01f);
   if(sed>cap||dh>0){float dep=dh>0?fminf(dh,sed):(sed-cap)*.3f;sed-=dep;H[p]+=dep*(1-u)*(1-v);H[p+1]+=dep*u*(1-v);H[p+N]+=dep*(1-u)*v;H[p+N+1]+=dep*u*v;}
   else{float er=fminf((cap-sed)*.28f,-dh);sed+=er;for(int bb=-R;bb<=R;bb++)for(int aa=-R;aa<=R;aa++)H[(j+bb)*(long)N+i+aa]-=er*bw[(bb+R)*7+aa+R];}
   sp=sqrtf(fmaxf(0,sp*sp-dh*4));sp=fminf(sp,6);wa*=.985f;}}
 for(long i=0;i<(long)N*N;i++)H[i]*=cell;}
// trapezoid parametrisation: texels follow the camera frustum
static void par(float u,float v,float*x,float*z){float t=mixf(v,v*v,.70f);*z=mixf(6.5f,-36.f,t);float W=mixf(14.f,60.f,powf(t,.8f));*x=(u-.5f)*W;}
static float terr(float h,float x,float z){float s=.62f,o=.35f*fbm(x*.22f,z*.22f,3,131)+.06f*x*.4f;float t=(h+o)/s,f=t-floorf(t);float g=ss(.0f,.42f,f)*.80f+.20f*f;return mixf(h,(floorf(t)+g)*s-o,.58f*ss(-.35f,.15f,fbm(x*.3f+4,z*.3f,3,133)));}
static float Hsm(float x,float z){return smp(HB,EN,(x-X0)/(X1-X0),(z-Z0)/(Z1-Z0));}
static float Hs(float x,float z){return smp(H,EN,(x-X0)/(X1-X0),(z-Z0)/(Z1-Z0));}
typedef struct{float h,crack,vein,strat;float c[3];}rk;
// scanned rock pressed into the sculpt. Walls take the layered cliff scan (its beds stay level), flats take the rubble scan
static void scan(float x,float y,float z,v3 n,float t,float ox,float*h,float*c,float wall,int big){int col=1;
 float ax=fabsf(n.x),az=fabsf(n.z);ax=ax*ax*ax*ax;az=az*az*az*az;float k=ax/(ax+az+1e-6f);k=ss(.25f,.75f,k);
 float v=-y/t+ox*.37f,u1=z/t+ox,u2=x/t+ox*.7f,fu=x/(t*.82f)+ox,fv=z/(t*.82f)-ox;
 *h=wall*(k*tx(SH1,1,0,u1,v)+(1-k)*tx(SH1,1,0,u2,v))+(1-wall)*(big?tx(SH1,1,0,fu*.86f+fv*.5f,fv*.86f-fu*.5f):tx(SH2,1,0,fu,fv));
 if(col)for(int q=0;q<3;q++)c[q]=wall*(k*tx(SC1,3,q,u1,v)+(1-k)*tx(SC1,3,q,u2,v))+(1-wall)*(big?tx(SC1,3,q,fu*.86f+fv*.5f,fv*.86f-fu*.5f):tx(SC2,3,q,fu,fv));}
static rk relief(float x,float z,float base,v3 n,float slope){rk r;float e1;
 float qx=x+.30f*fbm(x*.7f,z*.7f,3,71),qz=z+.30f*fbm(x*.7f+5,z*.7f+3,3,73);
 float yy=base+.16f*fbm(x*.45f,z*.45f,3,99);
 float wall=ss(.42f,.95f,slope+.25f*fbm(x*1.3f,z*1.3f,3,75));
 float a=shard((qx+yy*.25f)*.42f,(qz+yy*.25f)*.42f,81,&e1);
 float h1,h2,h3,c1[3],c2[3],c3[3];float tilt=.10f*x;
 scan(qx,yy+tilt,qz,n,5.2f,.13f,&h1,c1,wall,1);scan(x,yy+tilt,z,n,1.9f,.61f,&h2,c2,wall,1);scan(x,yy+tilt,z,n,.62f,.29f,&h3,c3,wall,0);
 r.h=a*.30f+h1*mixf(.42f,.80f,wall)+h2*mixf(.13f,.22f,wall)+h3*.030f;
 float cav=ss(-.12f,-.5f,h1)*.6f+ss(-.15f,-.5f,h2)*.4f;r.crack=cl(cav,0,1);r.strat=0;r.vein=0;
 for(int q=0;q<3;q++)r.c[q]=powf(c1[q]*c1[q]*c2[q]*c2[q]*c3[q],.2f);
 return r;}
static v3 sub(v3 a,v3 b){return(v3){a.x-b.x,a.y-b.y,a.z-b.z};}
static v3 crs(v3 a,v3 b){return(v3){a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
static float dt(v3 a,v3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static v3 nrm(v3 a){float l=1/sqrtf(dt(a,a)+1e-20f);return(v3){a.x*l,a.y*l,a.z*l};}
static v3 lp(v3 a,v3 b,float t){return(v3){mixf(a.x,b.x,t),mixf(a.y,b.y,t),mixf(a.z,b.z,t)};}
static void blur(float*A,int N,int r){float*T=malloc(sizeof(float)*N*(long)N);
 #pragma omp parallel for
 for(int y=0;y<N;y++){float s=0;float*a=A+y*(long)N;for(int i=-r;i<=r;i++)s+=a[i<0?0:i];for(int x=0;x<N;x++){T[y*(long)N+x]=s/(2*r+1);int o=x-r,n=x+r+1;s+=a[n>N-1?N-1:n]-a[o<0?0:o];}}
 #pragma omp parallel for
 for(int x=0;x<N;x++){float s=0;for(int i=-r;i<=r;i++)s+=T[(i<0?0:i)*(long)N+x];for(int y=0;y<N;y++){A[y*(long)N+x]=s/(2*r+1);int o=y-r,n=y+r+1;s+=T[(n>N-1?N-1:n)*(long)N+x]-T[(o<0?0:o)*(long)N+x];}}
 free(T);}
int main(int c,char**v){SH1=ld("h1.f32",1<<20);SH2=ld("h2.f32",1<<20);SC1=ld("c1.f32",3<<20);SC2=ld("c2.f32",3<<20);ceilM=!strcmp(v[1],"ceil");macroOnly=getenv("MACRO")!=0;int S=atoi(v[2]),G=atoi(v[3]);char fn[256];float sg=ceilM?-1:1;
 H=malloc(sizeof(float)*EN*(long)EN);
 #pragma omp parallel for schedule(dynamic,16)
 for(int j=0;j<EN;j++)for(int i=0;i<EN;i++)H[j*(long)EN+i]=macro(X0+(X1-X0)*i/(EN-1.f),Z0+(Z1-Z0)*j/(EN-1.f));
 erode(ceilM?60000:200000);
 {float*T=malloc(sizeof(float)*EN*(long)EN);
 #pragma omp parallel for
 for(int j=0;j<EN;j++)for(int i=0;i<EN;i++)T[j*(long)EN+i]=terr(H[j*(long)EN+i],X0+(X1-X0)*i/(EN-1.f),Z0+(Z1-Z0)*j/(EN-1.f));free(H);H=T;HB=malloc(sizeof(float)*EN*(long)EN);memcpy(HB,H,sizeof(float)*EN*(long)EN);for(int k=0;k<3;k++)blur(HB,EN,macroOnly?10:9);}
 // large-scale occlusion on a coarse grid
 int A=768;float*AO=malloc(sizeof(float)*A*A);
 #pragma omp parallel for schedule(dynamic,8)
 for(int j=0;j<A;j++)for(int i=0;i<A;i++){float x=X0+(X1-X0)*i/(A-1.f),z=Z0+(Z1-Z0)*j/(A-1.f),h=Hs(x,z),o=0;for(int k=0;k<16;k++){float an=(k+.5f)*.3926991f,mx=0;float ca=cosf(an),sa=sinf(an);for(float d=.08f;d<5;d*=1.38f){float t=(Hs(x+ca*d,z+sa*d)-h)/d*(1-d/6);if(t>mx)mx=t;}o+=mx/sqrtf(1+mx*mx);}AO[j*A+i]=1-o/16;}
 v3*P=malloc(sizeof(v3)*S*(long)S);float*CC=malloc(12*S*(long)S);float*cr=malloc(4*S*(long)S),*ve=malloc(4*S*(long)S),*st=malloc(4*S*(long)S);
 #pragma omp parallel for schedule(dynamic,16)
 for(int j=0;j<S;j++)for(int i=0;i<S;i++){float x,z;par((i+.5f)/S,(j+.5f)/S,&x,&z);float e=.12f;float h=Hsm(x,z);float gx=(Hsm(x+e,z)-Hsm(x-e,z))/(2*e),gz=(Hsm(x,z+e)-Hsm(x,z-e))/(2*e);float res=Hs(x,z)-h;float sl=sqrtf(gx*gx+gz*gz);
  float nl=1/sqrtf(1+gx*gx+gz*gz);rk r=relief(x,z,h*sg,(v3){-gx*nl,nl,-gz*nl},sl);if(macroOnly)r.h=0;long q=j*(long)S+i;
  // push fractures out along the surface normal so walls get overhangs
  float L=1/sqrtf(1+sl*sl);float k=r.h;h+=res*.0f;
  P[q]=(v3){x-gx*L*k,sg*(h+k*L),z-gz*L*k};cr[q]=r.crack;for(int k_=0;k_<3;k_++)CC[q*3+k_]=r.c[k_];ve[q]=r.vein;st[q]=r.strat;}
 // render mesh sampled from the prefiltered sculpt
 float*bx[3];for(int k=0;k<3;k++){bx[k]=malloc(4*S*(long)S);for(long q=0;q<(long)S*S;q++)bx[k][q]=k==0?P[q].x:k==1?P[q].y:P[q].z;int r=S/G/3;if(r<1)r=1;blur(bx[k],S,r);}
 v3*M=malloc(sizeof(v3)*(G+1)*(G+1)),*MN=malloc(sizeof(v3)*(G+1)*(G+1));
 for(int j=0;j<=G;j++)for(int i=0;i<=G;i++){float u=(float)i/G*S-.5f,w=(float)j/G*S-.5f;float o[3];for(int k=0;k<3;k++)o[k]=smp(bx[k],S,u/(S-1),w/(S-1));M[j*(G+1)+i]=(v3){o[0],o[1],o[2]};}
 #define MM(i,j) M[(j)*(G+1)+(i)]
 for(int j=0;j<=G;j++)for(int i=0;i<=G;i++){int a=i>0?i-1:i,b=i<G?i+1:i,d=j>0?j-1:j,e=j<G?j+1:j;v3 n=nrm(crs(sub(MM(b,j),MM(a,j)),sub(MM(i,e),MM(i,d))));if(n.y*sg<0){n.x=-n.x;n.y=-n.y;n.z=-n.z;}MN[j*(G+1)+i]=n;}
{int HM=c>5?atoi(v[5]):0;if(HM){float*o=malloc(12L*(HM+1)*(HM+1));
 #pragma omp parallel for
 for(int j=0;j<=HM;j++)for(int i=0;i<=HM;i++){float x=(float)i/HM*S-.5f,y=(float)j/HM*S-.5f;int a=cl(floorf(x),0,S-2),b=cl(floorf(y),0,S-2);float fx=cl(x-a,0,1),fy=cl(y-b,0,1);v3 p=lp(lp(P[b*(long)S+a],P[b*(long)S+a+1],fx),lp(P[(b+1)*(long)S+a],P[(b+1)*(long)S+a+1],fx),fy);float*w=o+3*(j*(long)(HM+1)+i);w[0]=p.x;w[1]=p.y;w[2]=p.z;}
 snprintf(fn,256,"%s_hi.bin",v[4]);FILE*f=fopen(fn,"wb");fwrite(o,12,(HM+1L)*(HM+1),f);fclose(f);free(o);}}
 snprintf(fn,256,"%s_mesh.bin",v[4]);FILE*f=fopen(fn,"wb");fwrite(M,sizeof(v3),(G+1)*(G+1),f);fwrite(MN,sizeof(v3),(G+1)*(G+1),f);fclose(f);
 uint8_t*N8=malloc(3L*S*S),*C8=malloc(3L*S*S),*O8=malloc(3L*S*S);
 // cavity from two blur radii of the hi-res height
 float*b1=malloc(4*S*(long)S),*b2=malloc(4*S*(long)S);for(long q=0;q<(long)S*S;q++)b1[q]=b2[q]=sg*P[q].y;blur(b1,S,S/900+1);blur(b1,S,S/900+1);blur(b2,S,S/170);blur(b2,S,S/170);
 #pragma omp parallel for schedule(dynamic,16)
 for(int j=0;j<S;j++)for(int i=0;i<S;i++){long q=j*(long)S+i;int a=i>0?i-1:i,b=i<S-1?i+1:i,d=j>0?j-1:j,e=j<S-1?j+1:j;
  v3 n=nrm(crs(sub(P[j*(long)S+b],P[j*(long)S+a]),sub(P[e*(long)S+i],P[d*(long)S+i])));if(n.y*sg<0){n.x=-n.x;n.y=-n.y;n.z=-n.z;}
  float u=(i+.5f)/S*G,w=(j+.5f)/S*G;int mi=(int)u,mj=(int)w;float fu=u-mi,fw=w-mj;
  v3 ln=nrm(lp(lp(MN[mj*(G+1)+mi],MN[mj*(G+1)+mi+1],fu),lp(MN[(mj+1)*(G+1)+mi],MN[(mj+1)*(G+1)+mi+1],fu),fw));
  v3 T=sub(MM(mi+1,mj),MM(mi,mj));v3 V=sub(MM(mi,mj+1),MM(mi,mj));float k=dt(T,ln);T=nrm((v3){T.x-ln.x*k,T.y-ln.y*k,T.z-ln.z*k});v3 B=crs(ln,T);if(dt(B,V)>0){B.x=-B.x;B.y=-B.y;B.z=-B.z;} // glTF: green points against image v
  v3 t=nrm((v3){dt(n,T),dt(n,B),fmaxf(dt(n,ln),.08f)});
  N8[q*3]=(uint8_t)(cl(t.x*.5f+.5f,0,1)*255+.5f);N8[q*3+1]=(uint8_t)(cl(t.y*.5f+.5f,0,1)*255+.5f);N8[q*3+2]=(uint8_t)(cl(t.z*.5f+.5f,0,1)*255+.5f);
  float x=P[q].x,z=P[q].z,hh=sg*P[q].y;float c1=cl((hh-b1[q])*22,-1,1),c2=cl((hh-b2[q])*3.2f,-1,1);
  float ao=smp(AO,A,(x-X0)/(X1-X0),(z-Z0)/(Z1-Z0));ao=cl(ao,0,1)*cl(1+.55f*fminf(c1,0)+.6f*fminf(c2,0),0,1)*(1-.45f*cr[q]);
  float up=n.y*sg;float tone=fbm(x*.7f,z*.7f,5,111),tn2=fbm(x*3.1f,z*3.1f,4,113),grain=fbm(x*40,z*40,3,115);
  float m_=(.80f+.55f*tone+.25f*tn2)*(1+.35f*fmaxf(c1,0)+.18f*c2)*(1-.55f*cr[q]);float dust=ss(.80f,.97f,up)*ss(-.2f,.3f,tn2+tone)*(ceilM?0:.35f);
  float R=cl(mixf(CC[q*3+2]*m_,.30f,dust),.02f,.85f),Gc=cl(mixf(CC[q*3+1]*m_,.295f,dust),.02f,.85f),Bl=cl(mixf(CC[q*3]*m_,.285f,dust),.02f,.85f);
  #define SR(x) (uint8_t)(255*powf(cl(x,0,1),1/2.2f)+.5f)
  C8[q*3]=SR(R);C8[q*3+1]=SR(Gc);C8[q*3+2]=SR(Bl);
  float wet=ss(.05f,.32f,fbm(x*.55f+7,z*.55f,4,121)-.2f*c2);float ro=cl(.80f+.14f*grain-.42f*wet*(1-dust)-.05f*c1,.24f,1);
  O8[q*3]=(uint8_t)(255*ao);O8[q*3+1]=(uint8_t)(255*ro);O8[q*3+2]=0;}
 const char*nm[3]={"normal","color","orm"};uint8_t*im[3]={N8,C8,O8};for(int k=0;k<3;k++){snprintf(fn,256,"%s_%s.ppm",v[4],nm[k]);f=fopen(fn,"wb");fprintf(f,"P6\n%d %d\n255\n",S,S);fwrite(im[k],1,3L*S*S,f);fclose(f);}
 return 0;}
