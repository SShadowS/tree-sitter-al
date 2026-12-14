// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #49, ruling 4): a namespace-qualified usercontrol add-in
namespace KA;

controladdin Ctl
{
    RequestedHeight = 100;
}
page 50103 Host
{
    layout { area(Content) { usercontrol(C; KA.Ctl) { } } }
}
