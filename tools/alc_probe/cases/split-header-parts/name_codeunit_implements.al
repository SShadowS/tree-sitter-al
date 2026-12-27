// expect: * accept
// source: alsem 2026-12-27: the name in an #elif chain, implements after it
interface IFoo { procedure P(); }
codeunit 50100
#if A
"C1"
#elif B
C2
#else
"C3"
#endif
implements IFoo
{
    procedure P() begin end;
}
