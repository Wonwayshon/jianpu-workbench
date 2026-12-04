declare name "ocarina";
declare license "GPL-3.0-only";
import("stdfaust.lib");
oc = library("ocarina.lib");

freq = hslider("freq",440,40,8000,.001);
gate = button("gate");
process = oc.tone(freq,gate,.8,0) : fi.dcblocker;
