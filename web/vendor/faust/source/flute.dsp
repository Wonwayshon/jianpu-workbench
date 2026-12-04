declare name "Dizi jet and membrane";
import("stdfaust.lib");
current=library("dizi-tube.lib");

freq=hslider("freq",760,200,1900,.001);
gate=button("gate");
touch=hslider("touch",.8,.4,1,.01);
color=hslider("color",0,0,1,1);
t=(+(1)~_)/ma.SR;
breath=en.asr(.022-.011*color,1,.054,gate);
pressure=breath*(.78+.15*touch+.035*exp(-t/.036))*(1+.011*os.osc(5.2));
tube=current.fluteModel(current.f2l(freq),.5,pm.blower(pressure,.04,2300,4,.004)) : fi.dcblocker;
// The membrane adds asymmetrically clipped partials and a narrow high resonance.
membrane(x)=ma.tanh((8+4*color)*x+.14)-ma.tanh(.14);
film=tube : membrane : fi.highpass(1,1100) : fi.resonbp(3600+950*color,1.45,.58+.19*color);
attack=no.noise : fi.resonbp(2700+750*color,1.4,.034+.026*color) : *(en.ar(.002,.026,gate));
process=(tube*.78+film+attack)*breath;
