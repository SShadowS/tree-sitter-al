// IMPL-01 B7a registry `na` evidence: an Implementation property inside a #if in a controladdin
// body (host preproc_conditional_controladdin).
// expect: * accept
// expect: TPL2 reject(AL0124)
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
controladdin C
{
#if TPL2
    Implementation = IFoo = FooImpl;
#endif
    RequestedHeight = 100;
}
