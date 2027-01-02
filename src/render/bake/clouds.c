// Offline cloudscape bake: ray-marched cumulus + cirrus seen from the circuit, lit by the game's sun direction.
//   gcc -O3 -march=native -ffast-math -fopenmp clouds.c -lm -o /tmp/clouds && /tmp/clouds 8192 1536 out.pgm (then halve it per tile: anti-aliases the distant banks)
// Output: greyscale, three stacked tiles (top to bottom): sqrt(sun scatter*2.5), sqrt(ambient), transmittance. u = atan2(x,z)/2pi, row 0 of
// each tile = zenith, elevation = v^2*90deg. Colour is applied at run time (sky.js) so the bake never has to be redone for grading.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#define PI 3.14159265f
#define N 128
static float base[N*N*N], det[N*N*N];
static unsigned h3(int x,int y,int z){unsigned h=x*374761393u+y*668265263u+z*2147483647u*3u+z*1274126177u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=2654435769u;return h^(h>>15);}
static float r3(int x,int y,int z){return (h3(x,y,z)&0xffffff)/16777216.f;}
static float sm(float a,float b,float x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}
static float cl(float x,float a,float b){return x<a?a:x>b?b:x;}
static float perlin(float x,float y,float z,int p){int X=floorf(x),Y=floorf(y),Z=floorf(z);float fx=x-X,fy=y-Y,fz=z-Z,u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10),w=fz*fz*fz*(fz*(fz*6-15)+10),r=0;
  for(int i=0;i<8;i++){int a=i&1,b=i>>1&1,c=i>>2;unsigned h=h3((X+a)%p,(Y+b)%p,(Z+c)%p);static const float g[12][3]={{1,1,0},{-1,1,0},{1,-1,0},{-1,-1,0},{1,0,1},{-1,0,1},{1,0,-1},{-1,0,-1},{0,1,1},{0,-1,1},{0,1,-1},{0,-1,-1}};const float*q=g[h%12];r+=(a?u:1-u)*(b?v:1-v)*(c?w:1-w)*(q[0]*(fx-a)+q[1]*(fy-b)+q[2]*(fz-c));}return r;}
static float worley(float x,float y,float z,int p){int X=floorf(x),Y=floorf(y),Z=floorf(z);float m=9;for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)for(int k=-1;k<2;k++){int a=(X+i+p)%p,b=(Y+j+p)%p,c=(Z+k+p)%p;float dx=X+i+r3(a,b,c)-x,dy=Y+j+r3(a+57,b,c)-y,dz=Z+k+r3(a,b+91,c)-z,d=dx*dx+dy*dy+dz*dz;if(d<m)m=d;}return 1-sqrtf(m);}
static float smp(const float*v,float x,float y,float z){x-=floorf(x);y-=floorf(y);z-=floorf(z);x*=N;y*=N;z*=N;int X=x,Y=y,Z=z;float a=x-X,b=y-Y,c=z-Z;X&=N-1;Y&=N-1;Z&=N-1;int X1=(X+1)&(N-1),Y1=(Y+1)&(N-1),Z1=(Z+1)&(N-1);
#define V(i,j,k) v[((k)*N+(j))*N+(i)]
  return (1-c)*((1-b)*((1-a)*V(X,Y,Z)+a*V(X1,Y,Z))+b*((1-a)*V(X,Y1,Z)+a*V(X1,Y1,Z)))+c*((1-b)*((1-a)*V(X,Y,Z1)+a*V(X1,Y,Z1))+b*((1-a)*V(X,Y1,Z1)+a*V(X1,Y1,Z1)));}
static const float R=6360e3f,B=1150,T=3300;static float S[3];
static const float art[4][4]={{5397,3814,1500,-0.20f},{9739,-613,1500,-0.20f},{-13894,-832,1500,-0.20f},{-5995,12234,1500,-0.20f}}; // by hand: four thin stray scraps cleared (x, z, radius, coverage)
static float cover(float x,float z){ // where the cumulus lives: inland build-ups, scattered over the sea, clearer around the sun
  float d=sqrtf(x*x+z*z)+1,far=sm(12000,40000,d)*.17f,c=smp(base,x/52000+.31f,.13f,z/52000+.7f)*(.42f+far*.4f)+smp(base,x/19000+.1f,.57f,z/19000+.2f)*(.35f+far*.6f)+smp(base,x/8200+.3f,.27f,z/8200+.6f)*(.23f-far);
  float hand=0;for(int i=0;i<4;i++){float u=x-art[i][0],w=z-art[i][1];hand+=art[i][3]*expf(-(u*u+w*w)/(art[i][2]*art[i][2]));}
  float inland=sm(2000,-16000,z),sun=(x*S[0]+z*S[2])/(d*sqrtf(S[0]*S[0]+S[2]*S[2]));
  return c+.10f*inland-.16f*sm(.72f,.97f,sun)*sm(16000,3000,d)-.022f*sm(14000,45000,d)-.05f*sm(5000,1500,d)-.075f+hand;}
static float dens(float x,float y,float z,float h,float cov,int fine){ // a solid mound (coverage x height) whose surface is displaced by billows: no thin sheets, hooks or orphaned scraps
  float e=(cov-.535f)*3.6f;e-=.16f*(1-sm(.08f,.4f,e));if(e<=0)return 0;float wob=(smp(base,x/2600+.2f,.37f,z/2600)-.5f)*260;
  float g=(h-B-wob-90)/(T-B-120);if(g<=-.02f||g>=1)return 0;float W=700,er=(.25f*(cover(x+W,z)+cover(x-W,z)+cover(x,z+W)+cover(x,z-W))-.535f)*3.6f,eh=cl(fminf(e,er*1.05f+.02f),0,1),H=.10f+.90f*powf(eh*.95f,1.3f),q=g/H;if(q>=1.25f)return 0;
  float m=fminf(cl(e*1.5f,0,.75f),fminf(q*5.f+.1f,(1.12f-q)*.95f));if(m<=-.35f)return 0;
  float n=smp(base,x/3600,h/3600,z/3600)*.58f+smp(base,x/1250+.4f,h/1250,z/1250)*.42f,amp=(.85f*sm(-.02f,.35f,q)+.3f)*(.4f+.6f*cl(e*2.2f,0,1));
  float d=m-.16f+(n-.50f)*amp;if(d<=0)return 0;
  if(fine){float k=sm(0,.3f,q),w=smp(det,x/780,h/780,z/780)*.6f+smp(det,x/250,h/250,z/250)*.4f;d-=(w*(1-k)*.6f+(1-w)*k)*.26f*(1-cl(d*2.2f,0,1));if(d<=0)return 0;}
  d=cl(d*3.f,0,1);return d*(.25f+.75f*d);}
static float hg(float c,float g){return (1-g*g)/(4*PI*powf(1+g*g-2*g*c,1.5f));}
int main(int n,char**a){int W=atoi(a[1]),H=atoi(a[2]);S[0]=-.85f;S[1]=.44f;S[2]=.30f;float l=sqrtf(S[0]*S[0]+S[1]*S[1]+S[2]*S[2]);for(int i=0;i<3;i++)S[i]/=l;
  #pragma omp parallel for
  for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){float x=(i+.5f)/N,y=(j+.5f)/N,z=(k+.5f)/N,p=0,am=1,s=0;int f=4;for(int o=0;o<5;o++){p+=am*perlin(x*f,y*f,z*f,f);s+=am;am*=.55f;f*=2;}p=.5f+p*.85f;
    float w=worley(x*4,y*4,z*4,4)*.6f+worley(x*8,y*8,z*8,8)*.27f+worley(x*16,y*16,z*16,16)*.13f;base[(k*N+j)*N+i]=cl(p*.55f+w*.55f,0,1);
    det[(k*N+j)*N+i]=cl(worley(x*6,y*6,z*6,6)*.55f+worley(x*12,y*12,z*12,12)*.3f+worley(x*24,y*24,z*24,24)*.15f,0,1);}
  unsigned char*o=calloc(W*H*3,1);
  #pragma omp parallel for schedule(dynamic,4)
  for(int j=0;j<H;j++)for(int i=0;i<W;i++){
    float v=1-(j+.5f)/H,el=v*v*PI/2,az=(i+.5f)/W*2*PI,ce=cosf(el),dx=sinf(az)*ce,dy=sinf(el),dz=cosf(az)*ce;
    float b=R*dy,t0=-b+sqrtf(b*b+2*R*B+B*B),t1=-b+sqrtf(b*b+2*R*T+T*T);if(t1>95000)t1=70000;
    float cs=dx*S[0]+dy*S[1]+dz*S[2],Tr=1,L=0,A=0,J=r3(i,j,7);
    float ph[4];for(int o=0;o<4;o++){float q=powf(.5f,o);ph[o]=.62f*hg(cs,.80f*q)+.14f*hg(cs,.93f*q)+.24f*hg(cs,-.18f*q);}
    float t=t0,big=0;int first=1;
    while(t<t1&&Tr>.01f){float st=cl(t*.0055f,34,260);if(first){t+=st*3*J;first=0;}
      float x=dx*t,y=dy*t,z=dz*t,h=y+(x*x+z*z)/(2*R),cov=cover(x,z),d=dens(x,y,z,h,cov,t<30000);
      if(d<=0){big+=1;t+=big>2?st*2.2f:st;continue;} if(big>2){big=0;t-=st*1.6f;continue;} big=0;
      float od=0,ls=30,lt=0;for(int k=0;k<8;k++){lt+=ls*.5f;float lx=x+S[0]*lt,ly=y+S[1]*lt,lz=z+S[2]*lt,lh=ly+(lx*lx+lz*lz)/(2*R);od+=dens(lx,ly,lz,lh,cover(lx,lz),k<4&&t<30000)*ls;lt+=ls*.5f;ls*=1.6f;}
      float sig=.045f,s=0,w=1,e=1;for(int o=0;o<4;o++){s+=w*ph[o]*expf(-od*sig*e);w*=.58f;e*=.34f;} // Wrenninge octaves stand in for multiple scattering
      float ou=0;{float q=90;for(int k=0;k<3;k++){ou+=dens(x,y+q,z,h+q,cov,0)*q;q*=2.2f;}}
      s*=1-.55f*expf(-od*sig*.9f-d*2.2f)*(1-sm(.1f,.9f,cs)); // beer-powder: creases between billows darken when lit from behind the viewer
      float g=cl((h-B)/(T-B),0,1),am=(.20f+.35f*powf(g,.6f)+.45f*expf(-ou*.011f)),dt=expf(-d*sig*st),q=Tr*(1-dt);L+=q*s;A+=q*am;Tr*=dt;t+=st;}
    // cirrus sheet at 8 km: anisotropic fibres
    {float C=8200,tc=-b+sqrtf(b*b+2*R*C+C*C),x=dx*tc,z=dz*tc,u=(x*.82f+z*.57f),w=(-x*.57f+z*.82f),wx=smp(base,x/60000,.3f,z/60000)*2600;
      float m=smp(base,x/70000+.5f,.8f,z/70000),f=smp(base,(u+wx)/52000,.21f,(w+wx*.5f)/11000)*.5f+smp(base,(u+wx)/21000,.61f,(w+wx*.6f)/3600)*.32f+smp(det,(u+wx)/9000,.4f,(w+wx*.7f)/1300)*.18f;
      float d=sm(.50f,.80f,f)*sm(.44f,.66f,m)*.32f*sm(.0f,.10f,el),q=Tr*d;L+=q*(.55f*hg(cs,.6f)+.09f);A+=q*.8f;Tr*=1-d;}
    float op=1-Tr;if(op>1e-4f){L/=op;A/=op;}else{L=.1f;A=.8f;}
    float r=(r3(i,j,3)-.5f);o[j*W+i]=cl(sqrtf(cl(L*2.5f,0,1))*255+.5f+r,0,255);o[(j+H)*W+i]=cl(sqrtf(cl(A,0,1))*255+.5f+r,0,255);o[(j+2*H)*W+i]=cl(Tr*255+.5f+r*(op>.004f),0,255);}
  FILE*f=fopen(a[3],"wb");fprintf(f,"P5\n%d %d\n255\n",W,H*3);fwrite(o,1,W*H*3,f);fclose(f);}
