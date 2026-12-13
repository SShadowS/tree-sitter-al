// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (ruling 4 control): a usercontrol add-in by plain name
namespace KA;

controladdin Ctl
{
    RequestedHeight = 100;
}
page 50103 Host
{
    layout { area(Content) { usercontrol(C; Ctl) { } } }
}
