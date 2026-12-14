// IMPL-01 B7a registry `na` evidence: an Implementation property inside a #if that continues a
// codeunit's var section (host preproc_split_var_section_tail).
// expect: * accept
// expect: TPL2 reject(AL0104,AL0107)
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
codeunit 50105 Cu
{
    var
        A: Integer;
#if TPL2
        Implementation = IFoo = FooImpl;
#endif

    procedure P()
    begin
        A := 1;
    end;
}
