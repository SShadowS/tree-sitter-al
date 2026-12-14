// IMPL-01: a non-name value (an integer), `Implementation = 1;`.
// expect: * reject(AL0107)
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41 (deferred item 117.1)
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
enum 50105 E implements IFoo
{
    Extensible = true;
    DefaultImplementation = IFoo = FooImpl;
    value(0; A)
    {
        Implementation = 1;
    }
}
