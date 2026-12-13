// IMPL-01: an empty value, `Implementation = ;`. AL0153 is semantic (docs/deferred-work.md item 37
// records it so): the compiler's list parser accepts an empty list, so the parser does too.
// expect: * reject(AL0153)
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41 (deferred item 117.1)
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
enum 50105 E implements IFoo
{
    Extensible = true;
    DefaultImplementation = IFoo = FooImpl;
    value(0; A)
    {
        Implementation = ;
    }
}
