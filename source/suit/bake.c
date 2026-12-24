// Bakes the simulated cloth, plus seams, stitching and joint ribs drawn in millimetres on the garment, to one unique map.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define S 4096
typedef unsigned char u8;
static float mn(float a,float b){return a<b?a:b;}static float mx(float a,float b){return a>b?a:b;}
static float ss(float a,float b,float x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}
static float g1(float x){return expf(-x*x);}
static float hs(int i){unsigned x=i*374761393u;x=(x^(x>>13))*1274126177u;return ((x^(x>>16))&0xffff)/65535.f;}
static float vn(float x){float f=floorf(x);int i=(int)f;x-=f;x=x*x*(3-2*x);return hs(i)*(1-x)+hs(i+1)*x;}
static float vn2(float x,float y){float f=floorf(y);int j=(int)f;y-=f;y=y*y*(3-2*y);return vn(x+j*57.13f)*(1-y)+vn(x+(j+1)*57.13f)*y;}
static float sho[3],ad[3],elbT,armL,hip,kn,ank,nk,lc[64][3];
typedef struct{float h,tone,rough;}Tx;
// one flat-felled seam: d metres across it, s metres along it, k fades the ends
static void seam(Tx*t,float d,float s,float k,int id){if(fabsf(d)>.05f||k<.004f)return;float w=.0074f;
  t->h+=k*(-.00115f*g1(d/.00085f)+.00062f*ss(-.0002f,.0007f,d)*ss(w+.0009f,w-.0002f,d));
  t->h+=k*.00052f*expf(-fabsf(d-.0035f)/.013f)*(vn(s/.0085f+id*31)+.6f*vn(s/.0043f+id*77)-.8f)*2.f;                 // the thread draws the cloth in, so it puckers
  for(int r=0;r<2;r++){float q=d-(r?.0058f:.0017f),u=s/.0043f+r*.5f;u-=floorf(u);float a=ss(.06f,.2f,u)*ss(.94f,.8f,u),b=g1(q/.00052f);t->h+=k*(.00050f*a*b-.00030f*g1(q/.0010f));t->tone*=1-k*.42f*a*b;t->rough+=k*.16f*a*b;}
  t->tone*=1-k*.50f*g1(d/.0008f)-k*.10f*g1((d-.0035f)/.006f);t->rough+=k*.05f*ss(-.001f,.001f,d)*ss(w+.001f,w-.001f,d);}
static void ribs(Tx*t,float s,float k){if(k<.004f)return;float T=.0150f,u=s/T;u-=floorf(u);float c=fabsf(u-.5f)*2,h=sqrtf(mx(0,1-c*c*.96f));t->h+=k*.0021f*(h-.55f);t->tone*=1-k*.34f*ss(.80f,1.f,c);t->rough+=k*.05f;}
static Tx detail(const float*p,int lab){Tx t={0,1,0};float x=fabsf(p[0]),y=p[1],z=p[2];int sd=p[0]>0;
  if(lab>=2&&lab<6){float q[3]={x-sho[0],y-sho[1],z-sho[2]},a=q[0]*ad[0]+q[1]*ad[1]+q[2]*ad[2],r[3],e1[3]={0,-1,0},e2[3];for(int i=0;i<3;i++)r[i]=q[i]-a*ad[i];float b=-ad[1];for(int i=0;i<3;i++)e1[i]-=b*ad[i];float l=sqrtf(e1[0]*e1[0]+e1[1]*e1[1]+e1[2]*e1[2]);for(int i=0;i<3;i++)e1[i]/=l;
    e2[0]=ad[1]*e1[2]-ad[2]*e1[1];e2[1]=ad[2]*e1[0]-ad[0]*e1[2];e2[2]=ad[0]*e1[1]-ad[1]*e1[0];if(e2[2]<0)for(int i=0;i<3;i++)e2[i]=-e2[i];
    float c=r[0]*e1[0]+r[1]*e1[1]+r[2]*e1[2],s=r[0]*e2[0]+r[1]*e2[1]+r[2]*e2[2],ph=atan2f(s,c),R=sqrtf(c*c+s*s);
    seam(&t,a-.062f,ph*R,1,1+sd);float w=.066f,ea=a-elbT;seam(&t,-(ea+w),ph*R,1,3+sd);seam(&t,ea-w,ph*R,1,5+sd);
    float e=cosf(ph-1.05f)*R;seam(&t,sinf(ph-1.05f)*R,a,(cosf(ph-1.05f)>0)*ss(w-.001f,w+.003f,fabsf(ea))*ss(.05f,.066f,a),7+sd);(void)e;
    float back=ss(.05f,.75f,-cosf(ph-.35f));ribs(&t,ea,back*ss(w-.004f,w-.018f,fabsf(ea)));
  }else if(lab>=6){float f=(z+.75f)/1.0f*63;f=f<0?0:f>62.99f?62.99f:f;int i=(int)f;f-=i;float cx=lc[i][0]*(1-f)+lc[i+1][0]*f,cy=lc[i][1]*(1-f)+lc[i+1][1]*f,ph=atan2f(x-cx,-(y-cy)),R=hypotf(x-cx,y-cy),w=.092f,ez=z-kn-.01f;
    seam(&t,ez-w,ph*R,1,11+sd);seam(&t,-(ez+w),ph*R,1,13+sd);
    float top=ss(hip-.05f,hip-.09f,z);seam(&t,sinf(ph-1.5708f)*R,z,(cosf(ph-1.5708f)>0)*top,15+sd);seam(&t,sinf(ph+1.5708f)*R,z,(cosf(ph+1.5708f)>0)*top*ss(w-.001f,w+.003f,fabsf(ez)),17+sd);
    ribs(&t,ez,ss(.10f,.80f,cosf(ph))*ss(w-.004f,w-.02f,fabsf(ez)));
    seam(&t,sinf(ph-.95f)*R,z,(cosf(ph-.95f)>0)*ss(w-.002f,w-.006f,fabsf(ez)),19+sd);seam(&t,-sinf(ph+.95f)*R,z,(cosf(ph+.95f)>0)*ss(w-.002f,w-.006f,fabsf(ez)),21+sd);
  }else{int fr=lab==1;float belt=hip+.105f,up=ss(belt+.012f,belt+.02f,z);
    if(fr){float px=.098f+.030f*ss(belt,nk-.06f,z);seam(&t,x-px,z,up*ss(nk-.012f,nk-.03f,z),23+sd);seam(&t,p[0],z,1-up,25);float pk=hip+.048f-(x-.06f)*.55f;seam(&t,pk-z,x,(1-up)*ss(.055f,.06f,x),27+sd);}
    else{seam(&t,p[0],z,1,29);seam(&t,(nk-.150f)-z,p[0],1,30);seam(&t,x-(.105f+.02f*ss(belt,nk-.15f,z)),z,up*ss(nk-.150f,nk-.156f,z),31+sd);}
  }return t;}
static void*xm(size_t n){void*p=calloc(n,1);if(!p){puts("oom");exit(1);}return p;}
static int n,m,ln,lt;
#define RAST(ax,ay,bx,by,cx_,cy_,...) {float D_=(bx-ax)*(cy_-ay)-(cx_-ax)*(by-ay);if(fabsf(D_)>1e-9f){int x0=(int)floorf(mn(ax,mn(bx,cx_))-.5f),x1=(int)ceilf(mx(ax,mx(bx,cx_))),y0=(int)floorf(mn(ay,mn(by,cy_))-.5f),y1=(int)ceilf(mx(ay,mx(by,cy_)));if(x0<0)x0=0;if(y0<0)y0=0;if(x1>S-1)x1=S-1;if(y1>S-1)y1=S-1;for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){float px=x+.5f-ax,py=y+.5f-ay,wb=(px*(cy_-ay)-(cx_-ax)*py)/D_,wc=((bx-ax)*py-px*(by-ay))/D_,wa=1-wb-wc;const float e_=-.004f;if(wa>=e_&&wb>=e_&&wc>=e_){size_t q=(size_t)y*S+x;__VA_ARGS__}}}}
int main(void){FILE*f=fopen("hi.bin","rb");size_t z=0;z+=fread(&n,4,1,f);z+=fread(&m,4,1,f);float*X=xm(12L*n),*N=xm(12L*n),*R=xm(12L*n),*U=xm(32L*m);int*F=xm(16L*m);z+=fread(X,12,n,f);z+=fread(N,12,n,f);z+=fread(R,12,n,f);z+=fread(F,16,m,f);z+=fread(U,32,m,f);fclose(f);
  f=fopen("meta.bin","rb");float h[14];z+=fread(h,4,14,f);memcpy(sho,h,12);memcpy(ad,h+3,12);elbT=h[6];armL=h[7];hip=h[8];kn=h[9];ank=h[10];nk=h[11];z+=fread(lc,12,64,f);int nf=m/16;int*lab=xm(4L*nf);z+=fread(lab,4,nf,f);fclose(f);
  float*pX=xm(12L*S*S),*pN=xm(12L*S*S),*H=xm(4L*S*S);u8*T=xm(2L*S*S),*M=xm(1L*S*S);
  for(int q_=0;q_<m;q_++){int l=lab[q_/16];for(int k=0;k<2;k++){int c[3]={0,1+k,2+k};int v[3];float u[3],w[3];for(int i=0;i<3;i++){v[i]=F[4*q_+c[i]];u[i]=U[8*q_+2*c[i]]*S;w[i]=(1-U[8*q_+2*c[i]+1])*S;}
    RAST(u[0],w[0],u[1],w[1],u[2],w[2],{float r[3];for(int i=0;i<3;i++){pX[3*q+i]=wa*X[3L*v[0]+i]+wb*X[3L*v[1]+i]+wc*X[3L*v[2]+i];pN[3*q+i]=wa*N[3L*v[0]+i]+wb*N[3L*v[1]+i]+wc*N[3L*v[2]+i];r[i]=wa*R[3L*v[0]+i]+wb*R[3L*v[1]+i]+wc*R[3L*v[2]+i];}
      Tx t=detail(r,l);H[q]=t.h;T[2*q]=(u8)(255*mx(0,mn(1,t.tone)));T[2*q+1]=(u8)(255*mx(0,mn(1,.5f+t.rough)));M[q]=1;})}}
  // the drawn detail tilts the simulated normal
  for(int y=1;y<S-1;y++)for(int x=1;x<S-1;x++){size_t q=(size_t)y*S+x;if(!M[q])continue;size_t a=M[q-1]?q-1:q,b=M[q+1]?q+1:q,c=M[q-S]?q-S:q,d=M[q+S]?q+S:q;if(a==b||c==d)continue;float ku=1.f/(b-a),kv=1.f/((d-c)/S),pu[3],pv[3],*nn=pN+3*q,r1[3],r2[3],bad=0;for(int i=0;i<3;i++){pu[i]=(pX[3*b+i]-pX[3*a+i])*ku;pv[i]=(pX[3*d+i]-pX[3*c+i])*kv;bad+=fabsf(pu[i])+fabsf(pv[i]);}if(bad>.006f)continue;
    r1[0]=pv[1]*nn[2]-pv[2]*nn[1];r1[1]=pv[2]*nn[0]-pv[0]*nn[2];r1[2]=pv[0]*nn[1]-pv[1]*nn[0];r2[0]=nn[1]*pu[2]-nn[2]*pu[1];r2[1]=nn[2]*pu[0]-nn[0]*pu[2];r2[2]=nn[0]*pu[1]-nn[1]*pu[0];float det=pu[0]*r1[0]+pu[1]*r1[1]+pu[2]*r1[2],hu=(H[b]-H[a])*ku,hv=(H[d]-H[c])*kv;if(fabsf(det)<1e-12f)continue;
    float g[3],gl=0;for(int i=0;i<3;i++){g[i]=(r1[i]*hu+r2[i]*hv)/det;gl+=g[i]*g[i];}gl=sqrtf(gl);float lim=gl>1.3f?1.3f/gl:1;for(int i=0;i<3;i++)nn[i]-=g[i]*lim;}
  free(X);free(N);free(R);free(F);free(U);free(pX);
  f=fopen("low.bin","rb");z+=fread(&ln,4,1,f);z+=fread(&lt,4,1,f);float*A=xm(12L*ln),*B=xm(12L*ln),*C=xm(24L*lt);int*G=xm(12L*lt);z+=fread(A,12,ln,f);z+=fread(B,12,ln,f);z+=fread(G,12,lt,f);z+=fread(C,24,lt,f);fclose(f);
  u8*O=xm(3L*S*S),*K=xm(1L*S*S);double dev=0;long cnt=0;
  for(int t=0;t<lt;t++){int*v=G+3*t;float u[3],w[3],q0[3],q1[3],s0[2],s1[2];for(int i=0;i<3;i++){u[i]=C[6*t+2*i]*S;w[i]=(1-C[6*t+2*i+1])*S;}
    for(int i=0;i<3;i++){q0[i]=A[3*v[1]+i]-A[3*v[0]+i];q1[i]=A[3*v[2]+i]-A[3*v[0]+i];}s0[0]=u[1]-u[0];s0[1]=w[1]-w[0];s1[0]=u[2]-u[0];s1[1]=w[2]-w[0];
    RAST(u[0],w[0],u[1],w[1],u[2],w[2],{if(!M[q])continue;float L[3],l=0;for(int i=0;i<3;i++){L[i]=wa*B[3*v[0]+i]+wb*B[3*v[1]+i]+wc*B[3*v[2]+i];l+=L[i]*L[i];}l=1/sqrtf(l);for(int i=0;i<3;i++)L[i]*=l;
      float a1[3]={q1[1]*L[2]-q1[2]*L[1],q1[2]*L[0]-q1[0]*L[2],q1[0]*L[1]-q1[1]*L[0]},a0[3]={L[1]*q0[2]-L[2]*q0[1],L[2]*q0[0]-L[0]*q0[2],L[0]*q0[1]-L[1]*q0[0]},Tn[3],Bn[3],lt_=0,lb=0;
      for(int i=0;i<3;i++){Tn[i]=a1[i]*s0[0]+a0[i]*s1[0];Bn[i]=a1[i]*s0[1]+a0[i]*s1[1];lt_+=Tn[i]*Tn[i];lb+=Bn[i]*Bn[i];}float sc=1/sqrtf(mx(lt_,lb)+1e-30f);for(int i=0;i<3;i++){Tn[i]*=sc;Bn[i]*=sc;}
      float*nn=pN+3*q,k=1/sqrtf(nn[0]*nn[0]+nn[1]*nn[1]+nn[2]*nn[2]+1e-20f),nz=(nn[0]*L[0]+nn[1]*L[1]+nn[2]*L[2])*k,nt=(nn[0]*Tn[0]+nn[1]*Tn[1]+nn[2]*Tn[2])*k,nb=(nn[0]*Bn[0]+nn[1]*Bn[1]+nn[2]*Bn[2])*k,tt=0,bb=0,tb=0;
      for(int i=0;i<3;i++){tt+=Tn[i]*Tn[i];bb+=Bn[i]*Bn[i];tb+=Tn[i]*Bn[i];}float dt=tt*bb-tb*tb;if(dt<1e-6f)continue;float a=(nt*bb-nb*tb)/dt,b=(nb*tt-nt*tb)/dt;if(nz<.12f)nz=.12f;float e=1/sqrtf(a*a+b*b+nz*nz);a*=e;b*=e;nz*=e;
      O[3*q]=(u8)(mx(0,mn(1,a*.5f+.5f))*255+.5f);O[3*q+1]=(u8)(mx(0,mn(1,b*.5f+.5f))*255+.5f);O[3*q+2]=(u8)(mx(0,mn(1,nz*.5f+.5f))*255+.5f);K[q]=255;dev+=nz;cnt++;})}
  printf("texels %ld mean nz %.3f\n",cnt,dev/cnt);
  f=fopen("nrm.raw","wb");fwrite(O,3,(size_t)S*S,f);fclose(f);f=fopen("tone.raw","wb");fwrite(T,2,(size_t)S*S,f);fclose(f);f=fopen("mask.raw","wb");fwrite(K,1,(size_t)S*S,f);fclose(f);return 0;}
