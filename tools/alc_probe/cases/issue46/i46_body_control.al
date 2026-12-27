// expect: * accept
// source: issue #46: control without extends, body holds a semicolon-less and a returning procedure
#if X
interface ISplit
#else
interface ISplit2
#endif
{
    procedure S(): Integer
    procedure T(A: Integer)
    procedure U(): Integer;
}
