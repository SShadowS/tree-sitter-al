// expect: * reject(AL0104,AL0107,AL0198)
// source: recorded 2026-12-13, alc 18.0.41 (issue #51, ruling 4): a chartpart source by number is a syntax error (chartpart-plain.al is the control)
namespace KA;

page 50103 Host
{
    layout { area(Content) { chartpart(C2; 5) { } } }
}
