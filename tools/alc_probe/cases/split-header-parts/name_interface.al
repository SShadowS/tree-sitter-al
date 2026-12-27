// expect: * accept
// source: alsem 2026-12-27: an interface name in the branches, extends after it
interface IBase { procedure P(); }
interface
#if A
"I1"
#else
"I2"
#endif
extends IBase
{
    procedure Q();
}
