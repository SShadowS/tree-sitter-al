// expect: * reject(AL0104,AL0198)
// source: recorded 2026-12-13, alc 18.0.41 (issue #49, ruling 4): a namespace-qualified chartpart source is a syntax error (chartpart-plain.al is the control)
namespace KA;

page 50103 Host
{
    layout { area(Content) { chartpart(C1; KA.X) { } } }
}
