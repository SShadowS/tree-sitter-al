// expect: * accept
// source: issue #46: a nested #if in the #else arm
interface IBaseA
{
    procedure A(): Integer;
}

interface IBaseB
{
    procedure B(): Integer;
}

#if X
interface ISplit extends IBaseA
#else
#if Y
interface ISplit extends IBaseB
#else
interface ISplit
#endif
#endif
{
    procedure S(): Integer;
}
