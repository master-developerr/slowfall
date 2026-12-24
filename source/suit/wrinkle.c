// Wrinkle simulation on a subdividing mesh. Each level the cloth is given a little more length than the shape under it
// allows, so it has to buckle; bending sets how wide the folds are, the leash how far they may leave the body.
// in: n m  P[n][3] R[n][3] att[n][6]={along,hoop,leash,pin,turn,0} axis[m][3] F[m][4] UV[m][4][2]   out: per level files
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
typedef float V3[3];
static int n,m;static float*P,*R,*A,*X,*UV;static int*F;
#define V(a,i) ((a)+3*(size_t)(i))
typedef struct{int a,b,f0,f1;}Edge;static Edge*E;static int ne;static int*FE; // FE[m][4]: edge from corner k to k+1
static void edges(void){size_t H=1;while(H<(size_t)m*6)H<<=1;int*h=malloc(H*sizeof(int));memset(h,-1,H*sizeof(int));E=malloc(sizeof(Edge)*m*4);FE=malloc(sizeof(int)*4*m);ne=0;
  for(int f=0;f<m;f++)for(int k=0;k<4;k++){int a=F[4*f+k],b=F[4*f+(k+1)%4],lo=a<b?a:b,hi=a<b?b:a;size_t q=((size_t)lo*73856093u^(size_t)hi*19349663u)&(H-1);while(h[q]>=0&&!(E[h[q]].a==lo&&E[h[q]].b==hi))q=(q+1)&(H-1);
    if(h[q]<0){h[q]=ne;E[ne++]=(Edge){lo,hi,f,-1};}else E[h[q]].f1=f;FE[4*f+k]=h[q];}free(h);}
static float*cc(const float*S,int lin,int dim){ // Catmull-Clark points (or plain averages)
  size_t N=(size_t)n+ne+m;float*O=calloc(N*dim,4);float*fp=O+(size_t)(n+ne)*dim,*ep=O+(size_t)n*dim;
  for(int f=0;f<m;f++)for(int d=0;d<dim;d++){float s=0;for(int k=0;k<4;k++)s+=S[(size_t)F[4*f+k]*dim+d];fp[(size_t)f*dim+d]=s/4;}
  for(int e=0;e<ne;e++)for(int d=0;d<dim;d++){float s=(S[(size_t)E[e].a*dim+d]+S[(size_t)E[e].b*dim+d])/2;if(!lin&&E[e].f1>=0)s=s*.5f+(fp[(size_t)E[e].f0*dim+d]+fp[(size_t)E[e].f1*dim+d])/4;ep[(size_t)e*dim+d]=s;}
  if(lin){memcpy(O,S,(size_t)n*dim*4);return O;}
  int*c=calloc(n,4),*bd=calloc(n,4);double*fs=calloc((size_t)n*dim,8),*es=calloc((size_t)n*dim,8),*bs=calloc((size_t)n*dim,8);int*fc=calloc(n,4);
  for(int f=0;f<m;f++)for(int k=0;k<4;k++){int v=F[4*f+k];fc[v]++;for(int d=0;d<dim;d++)fs[(size_t)v*dim+d]+=fp[(size_t)f*dim+d];}
  for(int e=0;e<ne;e++)for(int s=0;s<2;s++){int v=s?E[e].b:E[e].a,w=s?E[e].a:E[e].b;c[v]++;for(int d=0;d<dim;d++)es[(size_t)v*dim+d]+=(S[(size_t)v*dim+d]+S[(size_t)w*dim+d])/2;if(E[e].f1<0){bd[v]++;for(int d=0;d<dim;d++)bs[(size_t)v*dim+d]+=S[(size_t)w*dim+d];}}
  for(int v=0;v<n;v++)for(int d=0;d<dim;d++){size_t i=(size_t)v*dim+d;if(bd[v]==2)O[i]=S[i]*.75+bs[i]*.125;else if(bd[v])O[i]=S[i];else{double q=c[v];O[i]=(fs[i]/fc[v]+2*es[i]/q+(q-3)*S[i])/q;}}
  free(c);free(bd);free(fs);free(es);free(bs);free(fc);return O;}
static float*AX;
static void subdivide(void){edges();float*nX=cc(X,0,3),*nR=cc(R,0,3),*nA=cc(A,1,6);int M=4*m;int*G=malloc(16*(size_t)M);float*U=malloc(32*(size_t)M),*Y=malloc(12*(size_t)M);
  for(int f=0;f<m;f++)for(int k=0;k<4;k++){int q=4*f+k;G[4*q]=F[4*f+k];G[4*q+1]=n+FE[4*f+k];G[4*q+2]=n+ne+f;G[4*q+3]=n+FE[4*f+(k+3)%4];memcpy(Y+3*q,AX+3*f,12);
    for(int d=0;d<2;d++){float a=UV[8*f+2*k+d],b=UV[8*f+2*((k+1)%4)+d],c=UV[8*f+2*((k+2)%4)+d],e=UV[8*f+2*((k+3)%4)+d];U[8*q+d]=a;U[8*q+2+d]=(a+b)/2;U[8*q+4+d]=(a+b+c+e)/4;U[8*q+6+d]=(a+e)/2;}}
  free(X);free(R);free(A);free(F);free(UV);free(AX);X=nX;R=nR;A=nA;F=G;UV=U;AX=Y;n=n+ne+m;m=M;free(E);free(FE);}
static void normals(const float*S,float*N){memset(N,0,12*(size_t)n);for(int f=0;f<m;f++){float*a=V(S,F[4*f]),*b=V(S,F[4*f+1]),*c=V(S,F[4*f+2]),*d=V(S,F[4*f+3]),u[3],w[3];for(int i=0;i<3;i++){u[i]=c[i]-a[i];w[i]=d[i]-b[i];}float q[3]={u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]};for(int k=0;k<4;k++)for(int i=0;i<3;i++)V(N,F[4*f+k])[i]+=q[i];}
  for(int v=0;v<n;v++){float*q=V(N,v),l=sqrtf(q[0]*q[0]+q[1]*q[1]+q[2]*q[2])+1e-20f;for(int i=0;i<3;i++)q[i]/=l;}}
static unsigned rs=7;static float rnd(void){rs=rs*1664525u+1013904223u;return (rs>>8)/16777216.f-.5f;}
static void solve(int it,float gain,float kb,float leash,float ks,float seed){
  edges();float*N=malloc(12*(size_t)n),*B=malloc(12*(size_t)n);memcpy(B,X,12*(size_t)n);normals(B,N);int nc=ne+2*m;int*C=malloc(8*(size_t)nc);float*L=malloc(4*(size_t)nc);
  for(int e=0;e<ne;e++){C[2*e]=E[e].a;C[2*e+1]=E[e].b;}for(int f=0;f<m;f++){C[2*(ne+2*f)]=F[4*f];C[2*(ne+2*f)+1]=F[4*f+2];C[2*(ne+2*f+1)]=F[4*f+1];C[2*(ne+2*f+1)+1]=F[4*f+3];}
  for(int c=0;c<nc;c++){int a=C[2*c],b=C[2*c+1],f=c<ne?E[c].f0:(c-ne)/2;float d[3],r[3],l=0,q=0;for(int i=0;i<3;i++){d[i]=V(X,a)[i]-V(X,b)[i];r[i]=V(R,a)[i]-V(R,b)[i];l+=d[i]*d[i];q+=r[i]*r[i];}l=sqrtf(l);q=sqrtf(q)+1e-9f;
    float tn=(A[6*(size_t)a+4]+A[6*(size_t)b+4])/2,*ax=AX+3*f,al=fabsf(r[0]*ax[0]+r[1]*ax[1]+r[2]*ax[2])/q;if(al>1)al=1;float th=acosf(al)+tn;al=cosf(th)*cosf(th);
    float k=al*(A[6*(size_t)a]+A[6*(size_t)b])/2+(1-al)*(A[6*(size_t)a+1]+A[6*(size_t)b+1])/2;L[c]=l*(1+gain*k);}
  // opposite neighbours through each regular vertex, for bending
  int*nbh=malloc(16*(size_t)n),*deg=calloc(n,4);for(int e=0;e<ne;e++)for(int s=0;s<2;s++){int v=s?E[e].b:E[e].a;if(deg[v]<4)nbh[4*v+deg[v]]=s?E[e].a:E[e].b;deg[v]++;}
  for(int v=0;v<n;v++)if(deg[v]==4){int*q=nbh+4*v;float best=-2;int bi=1;for(int j=1;j<4;j++){float s=0,la=0,lb=0;for(int i=0;i<3;i++){float a=V(B,q[0])[i]-V(B,v)[i],b=V(B,q[j])[i]-V(B,v)[i];s-=a*b;la+=a*a;lb+=b*b;}s/=sqrtf(la*lb)+1e-12f;if(s>best){best=s;bi=j;}}int t=q[1];q[1]=q[bi];q[bi]=t;}
  float*D=calloc((size_t)n*3,4);for(int v=0;v<n;v++){float h=rnd()*seed*(1-A[6*(size_t)v+3]);for(int i=0;i<3;i++)D[3*(size_t)v+i]=N[3*(size_t)v+i]*h;}
  for(int s=0;s<3;s++){float*T=malloc(12*(size_t)n);memcpy(T,D,12*(size_t)n);for(int e=0;e<ne;e++)for(int i=0;i<3;i++){float g=(T[3*(size_t)E[e].b+i]-T[3*(size_t)E[e].a+i])*.18f;D[3*(size_t)E[e].a+i]+=g;D[3*(size_t)E[e].b+i]-=g;}free(T);}
  for(size_t i=0;i<(size_t)n*3;i++)X[i]=B[i]+D[i]*3;
  float*W=malloc(4*(size_t)n);for(int v=0;v<n;v++)W[v]=1-fminf(1,A[6*(size_t)v+3]);
  for(int t=0;t<it;t++){int back=t&1;
    for(int z=0;z<nc;z++){int c=back?nc-1-z:z;int a=C[2*c],b=C[2*c+1];float wa=W[a],wb=W[b],w=wa+wb;if(w<1e-4f)continue;float d[3],l=0;for(int i=0;i<3;i++){d[i]=V(X,a)[i]-V(X,b)[i];l+=d[i]*d[i];}l=sqrtf(l)+1e-12f;float s=(l-L[c])/l*(c<ne?ks:ks*.35f)/w;for(int i=0;i<3;i++){V(X,a)[i]-=d[i]*s*wa;V(X,b)[i]+=d[i]*s*wb;}}
    for(int v=0;v<n;v++)if(deg[v]==4){int*q=nbh+4*v;for(int p=0;p<4;p+=2){int a=q[p],b=q[p+1];for(int i=0;i<3;i++){float c=((V(X,a)[i]-V(B,a)[i])+(V(X,b)[i]-V(B,b)[i]))*.5f-(V(X,v)[i]-V(B,v)[i]);c*=kb;V(X,v)[i]+=c*.5f*W[v];V(X,a)[i]-=c*.25f*W[a];V(X,b)[i]-=c*.25f*W[b];}}}
    for(int v=0;v<n;v++){float*nn=V(N,v),d[3],h=0,r=A[6*(size_t)v+2]*leash;for(int i=0;i<3;i++){d[i]=V(X,v)[i]-V(B,v)[i];h+=d[i]*nn[i];}float g=0;for(int i=0;i<3;i++){d[i]-=h*nn[i];g+=d[i]*d[i];}g=sqrtf(g)+1e-12f;float hh=h>r?r+(h-r)*.3f:h<-r*.55f?-r*.55f+(h+r*.55f)*.3f:h;hh*=.996f;float gg=g>r*.8f?r*.8f:g;gg*=.985f;for(int i=0;i<3;i++)V(X,v)[i]=V(B,v)[i]+hh*nn[i]+d[i]*gg/g;}
  }
  double s=0;for(int v=0;v<n;v++){float h=0;for(int i=0;i<3;i++)h+=(V(X,v)[i]-V(B,v)[i])*V(N,v)[i];s+=h*h;}printf("level verts %d rms fold %.2f mm\n",n,1000*sqrt(s/n));fflush(stdout);
  free(N);free(B);free(C);free(L);free(nbh);free(deg);free(D);free(W);free(E);free(FE);}
static void rd(void*p,size_t z,FILE*f){if(fread(p,1,z,f)!=z){puts("short read");exit(1);}}
int main(int c,char**v){FILE*f=fopen("in.bin","rb");rd(&n,4,f);rd(&m,4,f);X=malloc(12*(size_t)n);R=malloc(12*(size_t)n);A=malloc(24*(size_t)n);AX=malloc(12*(size_t)m);F=malloc(16*(size_t)m);UV=malloc(32*(size_t)m);rd(X,12*(size_t)n,f);rd(R,12*(size_t)n,f);rd(A,24*(size_t)n,f);rd(AX,12*(size_t)m,f);rd(F,16*(size_t)m,f);rd(UV,32*(size_t)m,f);fclose(f);
  float g=c>1?atof(v[1]):1;solve(600,1.0f*g,.07f,1.15f,.85f,.005f);subdivide();solve(320,.55f*g,.10f,.40f,.85f,.0016f);subdivide();solve(140,.26f*g,.16f,.11f,.8f,.0004f);
  float*N=malloc(12*(size_t)n);normals(X,N);f=fopen("hi.bin","wb");fwrite(&n,4,1,f);fwrite(&m,4,1,f);fwrite(X,12,n,f);fwrite(N,12,n,f);fwrite(R,12,n,f);fwrite(F,16,m,f);fwrite(UV,32,m,f);fclose(f);return 0;}
