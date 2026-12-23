// Seamless close-up rock grain. RG = slope, B = cavity/height
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <stdint.h>
#define S 2048
static uint32_t h3(int x,int y,int z){uint32_t h=(uint32_t)x*374761393u+(uint32_t)y*668265263u+(uint32_t)z*2147483647u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=2246822519u;return h^(h>>13);}
static float hf(uint32_t h){return (h&0xffffff)/(float)0xffffff;}
static int md(int a,int m){a%=m;return a<0?a+m:a;}
static float g(int i,int j,int s,int P,float x,float y){float a=hf(h3(md(i,P),md(j,P),s))*6.2831853f;return cosf(a)*x+sinf(a)*y;}
static float mx(float a,float b,float t){return a+(b-a)*t;}
static float n(float u,float v,int P,int s){float x=u*P,y=v*P;int i=floorf(x),j=floorf(y);float fx=x-i,fy=y-j,a=fx*fx*(3-2*fx),b=fy*fy*(3-2*fy);return 1.5f*mx(mx(g(i,j,s,P,fx,fy),g(i+1,j,s,P,fx-1,fy),a),mx(g(i,j+1,s,P,fx,fy-1),g(i+1,j+1,s,P,fx-1,fy-1),a),b);}
static float f(float u,float v,int P,int o,int s){float a=.5f,r=0;for(int i=0;i<o;i++){r+=a*n(u,v,P,s+i);P*=2;a*=.52f;}return r;}
static float sh(float u,float v,int P,int s,float*e){float x=u*P,y=v*P;int i=floorf(x),j=floorf(y);float d1=9,d2=9,r=0;for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){uint32_t h=h3(md(i+a,P),md(j+b,P),s);float dx=x-(i+a+hf(h)),dy=y-(j+b+hf(h*7919u+13u)),d=dx*dx+dy*dy;if(d<d1){d2=d1;d1=d;float an=hf(h*104729u+7u)*6.2831853f,m=.3f+hf(h*31337u+3u);r=(cosf(an)*dx+sinf(an)*dy)*m+(hf(h*51u)-.5f)*.5f;}else if(d<d2)d2=d;}*e=sqrtf(d2)-sqrtf(d1);return r;}
int main(){float*H=malloc(4*S*S);
#pragma omp parallel for
for(int j=0;j<S;j++)for(int i=0;i<S;i++){float u=(i+.5f)/S,v=(j+.5f)/S;float wu=u+.03f*f(u,v,5,4,1),wv=v+.03f*f(u,v,5,4,9);float e1,e2,e3;
 float a=sh(wu,wv,7,21,&e1)/7,b=sh(wu,wv,19,23,&e2)/19,c=sh(wu,wv,53,25,&e3)/53;
 float cr=fmaxf(0,1-e1/.06f)*.012f*(f(u,v,4,3,31)>-.05f)+fmaxf(0,1-e2/.07f)*.004f;
 float pit=fmaxf(0,n(u,v,90,41)-.35f)*.010f;
 H[j*S+i]=a*.42f+b*.62f+c*.75f+f(u,v,20,7,51)*.021f+n(u,v,300,61)*.0011f+n(u,v,640,62)*.0006f-cr-pit;}
float*B=malloc(4*S*S);for(int j=0;j<S;j++)for(int i=0;i<S;i++){float s=0;int c=0;for(int b=-12;b<=12;b+=3)for(int a=-12;a<=12;a+=3){s+=H[md(j+b,S)*S+md(i+a,S)];c++;}B[j*S+i]=H[j*S+i]-s/c;}
FILE*o=fopen("out/detail.ppm","wb");fprintf(o,"P6\n%d %d\n255\n",S,S);
for(int j=0;j<S;j++)for(int i=0;i<S;i++){float gx=(H[j*S+md(i+1,S)]-H[j*S+md(i-1,S)])*S*.5f,gy=(H[md(j+1,S)*S+i]-H[md(j-1,S)*S+i])*S*.5f;float l=sqrtf(1+gx*gx+gy*gy);uint8_t p[3];float q[3]={gx/l*.5f+.5f,gy/l*.5f+.5f,.5f+B[j*S+i]*85+(H[j*S+i]*9)};for(int k=0;k<3;k++){float t=q[k]<0?0:q[k]>1?1:q[k];p[k]=t*255+.5f;}fwrite(p,1,3,o);}
fclose(o);}
